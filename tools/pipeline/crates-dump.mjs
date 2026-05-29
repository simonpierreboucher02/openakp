#!/usr/bin/env node
// Bulk ingestion from the OFFICIAL crates.io database dump — the sanctioned way
// to get the whole registry without hammering the API. One ~1.2GB download gives
// every crate + every dependency. We materialize the top-N crates by downloads
// (configurable) plus their real `depends_on` edges, all schema-validated.
//
//   node tools/pipeline/crates-dump.mjs [--limit N] [--out dir] [--dump <dir>] [--keep]
//
// --limit  how many crates to materialize, ranked by downloads (default 20000)
// --out    output workspace (default: content)
// --dump   path to an already-extracted dump dir (skips download/extract)
// --keep   keep the downloaded tarball + extracted CSVs
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, rmSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "./lib/store.mjs";
import { walk } from "../lib/walk.mjs";
import { readFileSync } from "node:fs";
import { semver, freshness, logScore } from "./lib/util.mjs";
import { slugify, finalize } from "../generate/_emit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const arg = (f, d) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : d; };
const has = (f) => process.argv.includes(f);

const LIMIT = Number(arg("--limit", 20000));
const OUT = join(REPO, arg("--out", "content"));
const DUMP_DIR_ARG = arg("--dump", null);
const KEEP = has("--keep");
const TMP = "/tmp/openakp-crates";
const TARBALL = `${TMP}.tar.gz`;
const URL = "https://static.crates.io/db-dump.tar.gz";
const C = { g: "\x1b[32m", y: "\x1b[33m", c: "\x1b[36m", dim: "\x1b[2m", b: "\x1b[1m", rst: "\x1b[0m" };
const NS = "io.crates";
const GEN = "openakp/crates-dump@0.1.0";
const now = new Date().toISOString();

// ---- streaming CSV parser (handles quotes, escaped "", newlines in fields) ----
function parseCsv(path, onRow) {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(path, { encoding: "utf8", highWaterMark: 1 << 20 });
    let field = "", row = [], inQuotes = false, pendingQuote = false;
    stream.on("data", (chunk) => {
      for (let i = 0; i < chunk.length; i++) {
        const ch = chunk[i];
        if (pendingQuote) {
          pendingQuote = false;
          if (ch === '"') { field += '"'; continue; }   // escaped ""
          inQuotes = false;                              // quote closed; process ch below
        }
        if (inQuotes) {
          if (ch === '"') pendingQuote = true; else field += ch;
          continue;
        }
        if (ch === '"') inQuotes = true;
        else if (ch === ",") { row.push(field); field = ""; }
        else if (ch === "\n") { row.push(field); onRow(row); row = []; field = ""; }
        else if (ch !== "\r") field += ch;
      }
    });
    stream.on("end", () => { if (field.length || row.length) { row.push(field); onRow(row); } resolve(); });
    stream.on("error", reject);
  });
}
const indexer = (header) => { const m = {}; header.forEach((h, i) => (m[h.trim()] = i)); return (row, name) => row[m[name]]; };

function cmpVer(a, b) {
  const k = (n) => { const m = String(n).match(/^(\d+)\.(\d+)\.(\d+)(?:[-+](.*))?/); return m ? [+m[1], +m[2], +m[3], m[4] ? 0 : 1, m[4] || ""] : [0, 0, 0, 0, ""]; };
  const ka = k(a), kb = k(b);
  for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return ka[4] < kb[4] ? -1 : ka[4] > kb[4] ? 1 : 0;
}

async function main() {
  // 1. obtain the dump --------------------------------------------------------
  let dataDir = DUMP_DIR_ARG;
  if (!dataDir) {
    if (!existsSync(TARBALL)) {
      console.log(`${C.c}↓${C.rst} downloading crates.io dump (~1.2 GB)…`);
      execSync(`curl -sSL -o ${TARBALL} ${URL}`, { stdio: "inherit" });
    } else console.log(`${C.dim}using cached tarball ${TARBALL}${C.rst}`);
    if (existsSync(TMP)) rmSync(TMP, { recursive: true, force: true });
    mkdirSync(TMP, { recursive: true });
    console.log(`${C.c}⇡${C.rst} extracting…`);
    execSync(`tar -xzf ${TARBALL} -C ${TMP}`);
    const top = readdirSync(TMP).map((d) => join(TMP, d)).find((d) => statSync(d).isDirectory() && existsSync(join(d, "data")));
    dataDir = join(top, "data");
  }
  const f = (name) => join(dataDir, name);
  console.log(`${C.dim}data: ${dataDir}${C.rst}\n`);

  // 2. crates.csv → all crate records ----------------------------------------
  const crates = new Map();    // id -> record
  const idToName = new Map();  // id -> name (all crates, for edge targets)
  {
    let get = null;
    await parseCsv(f("crates.csv"), (row) => {
      if (!get) { get = indexer(row); return; }
      const id = get(row, "id");
      const name = get(row, "name");
      if (!id || !name) return;
      idToName.set(id, name);
      crates.set(id, {
        id, name,
        description: get(row, "description") || "",
        homepage: get(row, "homepage") || "",
        documentation: get(row, "documentation") || "",
        repository: get(row, "repository") || "",
        downloads: Number(get(row, "downloads") || 0),
        created: get(row, "created_at") || "",
        updated: get(row, "updated_at") || ""
      });
    });
  }
  console.log(`${C.g}✓${C.rst} crates.csv: ${crates.size.toLocaleString()} crates`);

  // recent dumps keep download counts in a separate file
  if (existsSync(f("crate_downloads.csv"))) {
    let get = null, applied = 0;
    await parseCsv(f("crate_downloads.csv"), (row) => {
      if (!get) { get = indexer(row); return; }
      const cr = crates.get(get(row, "crate_id"));
      if (cr) { cr.downloads = Number(get(row, "downloads") || 0); applied++; }
    });
    console.log(`${C.g}✓${C.rst} crate_downloads.csv: applied ${applied.toLocaleString()} download counts`);
  } else {
    console.log(`${C.y}!${C.rst} no crate_downloads.csv — selection falls back to crates.csv downloads`);
  }

  // pick top-N by downloads
  const top = [...crates.values()].sort((a, b) => b.downloads - a.downloads).slice(0, LIMIT);
  const topIds = new Set(top.map((c) => c.id));
  console.log(`${C.g}✓${C.rst} selected top ${top.length.toLocaleString()} by downloads`);

  // 3. versions.csv → latest version + version_id for the top crates ----------
  const latest = new Map();   // crate_id -> { num, vid }
  {
    let get = null;
    await parseCsv(f("versions.csv"), (row) => {
      if (!get) { get = indexer(row); return; }
      const cid = get(row, "crate_id");
      if (!topIds.has(cid)) return;
      const num = get(row, "num");
      const vid = get(row, "id");
      const cur = latest.get(cid);
      if (!cur || cmpVer(num, cur.num) > 0) latest.set(cid, { num, vid });
    });
  }
  const vidToCid = new Map();
  for (const [cid, v] of latest) vidToCid.set(v.vid, cid);
  console.log(`${C.g}✓${C.rst} versions.csv: resolved latest version for ${latest.size.toLocaleString()} crates`);

  // 4. dependencies.csv → real depends_on edges (latest stable, normal kind) --
  const depsByOwner = new Map(); // owner crate_id -> Set(dep crate_id)
  {
    let get = null, scanned = 0;
    await parseCsv(f("dependencies.csv"), (row) => {
      if (!get) { get = indexer(row); return; }
      if ((++scanned % 2_000_000) === 0) process.stdout.write(`${C.dim}  …scanned ${scanned.toLocaleString()} dependency rows${C.rst}\r`);
      const vid = get(row, "version_id");
      const owner = vidToCid.get(vid);
      if (!owner) return;
      if (get(row, "kind") !== "0") return;                 // 0 = normal
      const opt = get(row, "optional");
      if (opt === "t" || opt === "true") return;
      const depId = get(row, "crate_id");
      if (!depsByOwner.has(owner)) depsByOwner.set(owner, new Set());
      depsByOwner.get(owner).add(depId);
    });
  }
  console.log(`\n${C.g}✓${C.rst} dependencies.csv: edges for ${depsByOwner.size.toLocaleString()} crates`);

  // 5. build + validate + write ----------------------------------------------
  const store = new Store();
  for (const cr of top) {
    const lv = latest.get(cr.id);
    const version = semver(lv?.num || "0.0.0");
    const slug = slugify(cr.name);
    const scores = { confidence: 0.6 };
    const fr = freshness(cr.updated); if (fr != null) scores.freshness = fr;
    if (cr.downloads) { scores.community = logScore(cr.downloads, 9); scores.reputation = logScore(cr.downloads, 9); }
    const obj = finalize({
      akp: "0.1",
      id: `akp:${NS}:capability:${slug}@${version}`,
      type: "capability",
      name: cr.name,
      slug,
      version,
      summary: (cr.description || `${cr.name} — a Rust crate.`).slice(0, 280),
      publisher: { domain: "crates.io", name: "crates.io" },
      license: "proprietary",
      created: cr.created || undefined,
      updated: cr.updated || undefined,
      tags: ["cargo", "rust"],
      provider: { name: cr.name, kind: "library", url: cr.homepage || cr.documentation || undefined, repository: cr.repository || undefined },
      interface: "library",
      installation: { manager: "cargo", package: cr.name, command: `cargo add ${cr.name}` },
      metrics: { downloads: cr.downloads },
      scores
    }, { generator: GEN, sources: [{ title: cr.name, url: `https://crates.io/crates/${cr.name}` }], now });
    if (store.addObject(obj)) {
      for (const depId of depsByOwner.get(cr.id) || []) {
        const depName = idToName.get(depId);
        if (depName) store.addEdge({ type: "depends_on", from: obj.id, to: `akp:${NS}:capability:${slugify(depName)}`, weight: 0.7, evidence: { title: "Cargo.toml dependencies", url: `https://crates.io/crates/${cr.name}` } });
      }
    }
  }

  // fold the curated examples so the corpus has skills/workflows/knowledge too
  for (const file of walk(join(REPO, "examples", "objects"), ".json")) {
    try { store.addObject(JSON.parse(readFileSync(file, "utf8"))); } catch { /* skip */ }
  }
  for (const file of walk(join(REPO, "examples", "relationships"), ".json")) {
    try { for (const e of JSON.parse(readFileSync(file, "utf8"))) store.addEdge(e); } catch { /* skip */ }
  }
  if (existsSync(join(REPO, "examples", "verification"))) for (const file of walk(join(REPO, "examples", "verification"), ".json")) {
    try { store.addVerification(JSON.parse(readFileSync(file, "utf8"))); } catch { /* skip */ }
  }

  console.log(`${C.dim}writing ${store.objects.size.toLocaleString()} objects…${C.rst}`);
  store.write(OUT, { clean: true });

  const c = store.counts();
  console.log(`\n${C.b}Ingested (crates.io dump)${C.rst} → ${OUT.replace(REPO + "/", "")}`);
  console.log(`  capabilities ${c.capability.toLocaleString()}`);
  console.log(`  skills       ${c.skill}`);
  console.log(`  ${C.dim}─────────────${C.rst}`);
  console.log(`  objects      ${C.b}${store.objects.size.toLocaleString()}${C.rst}`);
  console.log(`  edges        ${C.b}${store.edges.size.toLocaleString()}${C.rst} ${C.dim}real depends_on${C.rst}`);
  if (store.dropped.length) console.log(`  ${C.y}dropped ${store.dropped.length}${C.rst} (failed validation)`);
  console.log(`  ${C.dim}unresolved targets: ${store.unresolvedTargets().size.toLocaleString()}${C.rst}`);

  if (!KEEP && !DUMP_DIR_ARG) { rmSync(TMP, { recursive: true, force: true }); rmSync(TARBALL, { force: true }); }
  console.log(`\n${C.g}Done.${C.rst} Serve: ${C.c}node registry/server.mjs --root ${arg("--out", "content")}${C.rst}\n`);
}

main().catch((e) => { console.error("crates-dump error:", e.message); process.exit(1); });
