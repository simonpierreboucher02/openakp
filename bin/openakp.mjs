#!/usr/bin/env node
// openakp — the OpenAKP command-line interface.
//
//   openakp <command> [args] [--root <dir>]
//
// Commands that operate on a local workspace (default: ./examples) :
//   search, show, graph, verify, manifest, stats
// Commands that wrap the reference tooling:
//   validate, build, generate
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve as resolvePath } from "node:path";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { loadWorkspace, resolve, counts, qualityScore, digestOf } from "../tools/lib/workspace.mjs";
import { buildAjv, SCHEMA_BY_TYPE } from "../tools/lib/schemas.mjs";
import { parseAkid, namespaceToDomain } from "../tools/lib/akid.mjs";
import { walk } from "../tools/lib/walk.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const C = {
  g: "\x1b[32m", r: "\x1b[31m", y: "\x1b[33m", b: "\x1b[34m", c: "\x1b[36m",
  dim: "\x1b[2m", bold: "\x1b[1m", rst: "\x1b[0m"
};

// --- arg parsing -------------------------------------------------------------
function parse(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) flags[key] = true;
      else { flags[key] = next; i++; }
    } else positional.push(a);
  }
  return { positional, flags };
}

function workspaceRoot(flags) {
  return resolvePath(flags.root ? String(flags.root) : join(ROOT, "examples"));
}

function bar(score, width = 12) {
  if (score == null) return C.dim + "—".padEnd(width) + C.rst;
  const n = Math.round(score * width);
  const col = score >= 0.75 ? C.g : score >= 0.5 ? C.y : C.r;
  return col + "█".repeat(n) + C.dim + "░".repeat(width - n) + C.rst;
}

// --- command: spawn wrappers -------------------------------------------------
function delegate(scriptRel, args) {
  const child = spawn(process.execPath, [join(ROOT, scriptRel), ...args], { stdio: "inherit" });
  child.on("exit", (code) => process.exit(code ?? 0));
}

// --- command: search ---------------------------------------------------------
function cmdSearch(positional, flags) {
  const q = positional.join(" ").toLowerCase();
  const ws = loadWorkspace(workspaceRoot(flags));
  const limit = Number(flags.limit ?? 20);
  let items = ws.objects.map((o) => {
    const hay = `${o.id} ${o.name} ${o.summary ?? ""} ${(o.tags ?? []).join(" ")}`.toLowerCase();
    let rel = 0;
    if (!q) rel = 1;
    else for (const term of q.split(/\s+/)) if (hay.includes(term)) rel++;
    return { o, rel, quality: qualityScore(o.scores) ?? 0 };
  }).filter((x) => x.rel > 0);

  if (flags.type) items = items.filter((x) => x.o.type === flags.type);
  if (flags.tag) items = items.filter((x) => (x.o.tags ?? []).includes(String(flags.tag)));
  if (flags.publisher) items = items.filter((x) => x.o.publisher?.domain === flags.publisher);

  items.sort((a, b) => b.rel - a.rel || b.quality - a.quality);
  items = items.slice(0, limit);

  if (!items.length) { console.log(`${C.dim}No matches.${C.rst}`); return; }
  console.log(`\n${C.bold}${items.length}${C.rst} result(s)${q ? ` for ${C.c}${q}${C.rst}` : ""}:\n`);
  for (const { o, quality } of items) {
    const typeTag = `${C.b}${o.type.padEnd(10)}${C.rst}`;
    console.log(`  ${typeTag} ${C.bold}${o.name}${C.rst} ${C.dim}${o.id}${C.rst}`);
    if (o.summary) console.log(`             ${o.summary}`);
    console.log(`             quality ${bar(quality)} ${C.dim}${quality.toFixed(2)}${C.rst}  ${C.dim}tags: ${(o.tags ?? []).join(", ") || "—"}${C.rst}\n`);
  }
}

// --- command: show -----------------------------------------------------------
function cmdShow(positional, flags) {
  const akid = positional[0];
  if (!akid) die("usage: openakp show <akid> [--json]");
  const ws = loadWorkspace(workspaceRoot(flags));
  const o = resolve(ws, akid);
  if (!o) die(`not found in workspace: ${akid}`);
  if (flags.json) { const { __file, ...clean } = o; console.log(JSON.stringify(clean, null, 2)); return; }

  console.log(`\n${C.bold}${o.name}${C.rst}  ${C.dim}(${o.type})${C.rst}`);
  console.log(`${C.c}${o.id}${C.rst}`);
  if (o.summary) console.log(`\n${o.summary}`);
  console.log(`\n${C.dim}publisher${C.rst}  ${o.publisher?.name ?? "—"} (${o.publisher?.domain ?? "—"})`);
  console.log(`${C.dim}license  ${C.rst}  ${o.license ?? "—"}    ${C.dim}updated${C.rst} ${o.updated ?? "—"}`);
  if (o.scores) {
    console.log(`\n${C.dim}scores${C.rst}`);
    for (const [k, v] of Object.entries(o.scores)) console.log(`  ${k.padEnd(18)} ${bar(v)} ${v.toFixed(2)}`);
    const q = qualityScore(o.scores);
    if (q != null) console.log(`  ${C.bold}${"composite".padEnd(18)}${C.rst} ${bar(q)} ${q.toFixed(2)}`);
  }
  if (o.type === "skill") {
    console.log(`\n${C.dim}goal${C.rst}  ${o.goal}`);
    console.log(`${C.dim}steps${C.rst} ${(o.steps ?? []).length}   ${C.dim}validation${C.rst} ${(o.validation ?? []).length}   ${C.dim}risk${C.rst} ${o.riskLevel ?? "—"}`);
  }
  const rels = (o.relationships ?? []);
  if (rels.length) {
    console.log(`\n${C.dim}relationships${C.rst}`);
    for (const r of rels) console.log(`  ${C.y}${r.type.padEnd(14)}${C.rst}→ ${r.to}`);
  }
  console.log();
}

// --- command: graph ----------------------------------------------------------
function cmdGraph(positional, flags) {
  const start = positional[0];
  if (!start) die("usage: openakp graph <akid> [--depth N] [--direction out|in|both] [--edge type]");
  const ws = loadWorkspace(workspaceRoot(flags));
  const root = resolve(ws, start);
  const startId = root ? root.id : start;
  const depth = Number(flags.depth ?? 1);
  const direction = String(flags.direction ?? "out");
  const edgeType = flags.edge ? String(flags.edge) : null;

  const adj = (id) => ws.edges.filter((e) => {
    if (edgeType && e.type !== edgeType) return false;
    if (direction === "out") return e.from === id;
    if (direction === "in") return e.to === id;
    return e.from === id || e.to === id;
  });

  const seen = new Set([startId]);
  const nameOf = (id) => ws.nodes.get(id)?.name || `${C.dim}(unresolved)${C.rst}`;
  console.log(`\n${C.bold}${startId}${C.rst} ${C.dim}${nameOf(startId)}${C.rst}`);

  const walkNode = (id, d, prefix) => {
    if (d > depth) return;
    const edges = adj(id);
    edges.forEach((e, i) => {
      const last = i === edges.length - 1;
      const other = direction === "in" ? e.from : direction === "out" ? e.to : (e.from === id ? e.to : e.from);
      const arrow = direction === "in" ? "←" : direction === "both" ? "↔" : "→";
      const branch = last ? "└─" : "├─";
      const node = ws.nodes.get(other);
      const tag = node?.resolved ? "" : ` ${C.dim}[unresolved]${C.rst}`;
      console.log(`${prefix}${branch} ${C.y}${e.type}${C.rst} ${arrow} ${C.c}${other}${C.rst}${tag}`);
      if (!seen.has(other) && d < depth) {
        seen.add(other);
        walkNode(other, d + 1, prefix + (last ? "   " : "│  "));
      }
    });
  };
  walkNode(startId, 1, "");
  console.log();
}

// --- command: verify (static) ------------------------------------------------
function cmdVerify(positional, flags) {
  const akid = positional[0];
  if (!akid) die("usage: openakp verify <akid>");
  const ws = loadWorkspace(workspaceRoot(flags));
  const o = resolve(ws, akid);
  if (!o) die(`not found in workspace: ${akid}`);
  const { __file, ...clean } = o;

  console.log(`\n${C.bold}Static verification${C.rst} of ${C.c}${o.id}${C.rst}\n`);
  let ok = true;
  const line = (pass, label, detail = "") => {
    if (!pass) ok = false;
    console.log(`  ${pass ? C.g + "✓" : C.r + "✗"}${C.rst} ${label}${detail ? "  " + C.dim + detail + C.rst : ""}`);
  };

  // 1. schema
  const ajv = buildAjv();
  const validate = ajv.getSchema(SCHEMA_BY_TYPE[o.type]);
  const schemaOk = validate(clean);
  line(schemaOk, "schema conformance", schemaOk ? "" : (validate.errors?.[0]?.message ?? ""));

  // 2. namespace/domain binding
  const { namespace } = parseAkid(o.id);
  const domain = namespaceToDomain(namespace);
  const bindOk = o.publisher?.domain === domain || (o.publisher?.domain || "").endsWith(domain.split(".").slice(-2).join("."));
  line(bindOk, "namespace ↔ publisher domain", `${namespace} → ${domain}  publisher=${o.publisher?.domain}`);

  // 3. digest integrity (if present)
  if (clean.digest) {
    const recomputed = digestOf(o);
    line(recomputed === clean.digest, "digest integrity", recomputed === clean.digest ? clean.digest : `expected ${clean.digest} got ${recomputed}`);
  } else {
    console.log(`  ${C.dim}•${C.rst} no digest present ${C.dim}(integrity not pinned)${C.rst}`);
  }

  // 4. verification records
  const vDir = join(workspaceRoot(flags), "verification");
  const records = [];
  if (existsSync(vDir)) for (const f of walk(vDir, ".json")) {
    try {
      const rec = JSON.parse(readFileSync(f, "utf8"));
      const subj = (rec.subject || "").split("#")[0].split("@")[0];
      if (subj === o.id.split("@")[0]) records.push(rec);
    } catch { /* skip */ }
  }
  if (records.length) {
    const passed = records.filter((r) => r.outcome === "passed").length;
    line(passed > 0, "verification records", `${passed}/${records.length} passed (latest: ${records[0].outcome})`);
  } else {
    console.log(`  ${C.dim}•${C.rst} no verification records found ${C.dim}(score would be absent, not zero)${C.rst}`);
  }

  console.log(`\n${ok ? C.g + "Static checks passed." : C.r + "Static checks failed."}${C.rst}`);
  console.log(`${C.dim}Note: execution-based verification (running steps + validation) is v0.3 — see spec/06-verification.md${C.rst}\n`);
  process.exit(ok ? 0 : 1);
}

// --- command: manifest -------------------------------------------------------
function cmdManifest(positional, flags) {
  const root = workspaceRoot(flags);
  const ws = loadWorkspace(root);
  const c = counts(ws);
  const path = join(root, ".well-known", "openakp.json");
  if (!existsSync(path)) die(`no manifest at ${path}`);
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  const current = manifest.counts ?? {};
  const drift = ["knowledge", "skill", "workflow", "capability"].some((k) => (current[k] ?? 0) !== c[k]);

  console.log(`\n${C.bold}Manifest counts${C.rst} (${path.replace(ROOT + "/", "")})\n`);
  for (const k of ["knowledge", "skill", "workflow", "capability", "relationship"]) {
    const same = (current[k] ?? 0) === c[k];
    console.log(`  ${k.padEnd(14)} manifest=${String(current[k] ?? 0).padStart(4)}  actual=${String(c[k]).padStart(4)}  ${same ? C.g + "ok" : C.r + "drift"}${C.rst}`);
  }
  if (flags.write) {
    manifest.counts = c;
    writeFileSync(path, JSON.stringify(manifest, null, 2) + "\n");
    console.log(`\n${C.g}Wrote updated counts to manifest.${C.rst}\n`);
  } else if (drift) {
    console.log(`\n${C.y}Counts drift — run with --write to fix.${C.rst}\n`);
    process.exit(1);
  } else console.log(`\n${C.g}Manifest is in sync.${C.rst}\n`);
}

// --- command: stats ----------------------------------------------------------
function cmdStats(positional, flags) {
  const ws = loadWorkspace(workspaceRoot(flags));
  const c = counts(ws);
  const unresolved = [...ws.nodes.values()].filter((n) => !n.resolved).length;
  const publishers = new Set(ws.objects.map((o) => o.publisher?.domain)).size;
  console.log(`\n${C.bold}OpenAKP workspace${C.rst}  ${C.dim}${ws.root.replace(ROOT + "/", "")}${C.rst}\n`);
  console.log(`  knowledge    ${c.knowledge}`);
  console.log(`  skills       ${c.skill}`);
  console.log(`  workflows    ${c.workflow}`);
  console.log(`  capabilities ${c.capability}`);
  console.log(`  ${C.dim}─────────────${C.rst}`);
  console.log(`  objects      ${ws.objects.length}`);
  console.log(`  edges        ${c.relationship}  ${C.dim}(${unresolved} unresolved target node(s))${C.rst}`);
  console.log(`  publishers   ${publishers}`);
  console.log();
}

// --- help --------------------------------------------------------------------
function help() {
  console.log(`${C.bold}openakp${C.rst} — the Open Agent Knowledge Protocol CLI

${C.bold}Usage${C.rst}
  openakp <command> [args] [--root <dir>]

${C.bold}Discover${C.rst}
  search <query>        Search the workspace (ranked by composite quality score)
                        flags: --type --tag --publisher --limit
  show <akid>           Show an object (--json for the full document)
  graph <akid>          Traverse relationships
                        flags: --depth N --direction out|in|both --edge <type>
  stats                 Summarize the workspace

${C.bold}Author & verify${C.rst}
  validate [path...]    Validate documents against the v0.1 schemas
  verify <akid>         Static verification: schema, binding, digest, records
  generate <source>     Generate objects (github | openapi | readme)
  build [--check]       Build catalog.json + graph.json
  manifest [--write]    Check / fix discovery-manifest counts

${C.bold}Examples${C.rst}
  openakp search docker --type skill
  openakp show akp:com.docker:skill:run-container
  openakp graph akp:com.docker:skill:run-container --depth 2 --direction both
  openakp verify akp:com.docker:skill:run-container
  openakp generate github vercel/next.js --knowledge

${C.dim}Default workspace: ./examples (override with --root).${C.rst}`);
}

// --- dispatch ----------------------------------------------------------------
function die(msg) { console.error(`${C.r}error:${C.rst} ${msg}`); process.exit(2); }

const [cmd, ...rest] = process.argv.slice(2);
const { positional, flags } = parse(rest);

try {
  switch (cmd) {
    case "search": cmdSearch(positional, flags); break;
    case "show": cmdShow(positional, flags); break;
    case "graph": cmdGraph(positional, flags); break;
    case "verify": cmdVerify(positional, flags); break;
    case "manifest": cmdManifest(positional, flags); break;
    case "stats": cmdStats(positional, flags); break;
    case "validate": delegate("tools/validate.mjs", rest); break;
    case "build": delegate("tools/build-catalog.mjs", rest); break;
    case "generate": delegate("tools/generate/index.mjs", rest); break;
    case undefined: case "help": case "--help": case "-h": help(); break;
    default: die(`unknown command: ${cmd}  (try 'openakp help')`);
  }
} catch (e) {
  die(e.message);
}
