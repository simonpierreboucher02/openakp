#!/usr/bin/env node
// OpenAKP ingestion pipeline — turns real registries into validated AKP objects
// and real depends_on relationships, expanding the dependency graph by BFS.
//
//   node tools/pipeline/run.mjs [--config <file>] [--out <dir>] [--max N]
//                               [--depth N] [--concurrency N] [--clean] [--no-github]
//
// Every object is fetched from a live source and schema-validated before it is
// written. Nothing is fabricated; the report states exactly what was ingested,
// dropped, and skipped.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runPool } from "./lib/pool.mjs";
import { Store } from "./lib/store.mjs";
import { ingestNpm } from "./sources/npm.mjs";
import { ingestPypi } from "./sources/pypi.mjs";
import { ingestGithub } from "./sources/github.mjs";
import { ingestCrates } from "./sources/crates.mjs";
import { ingestGo } from "./sources/go.mjs";
import { ingestTldr } from "./sources/tldr.mjs";
import { ingestGem } from "./sources/rubygems.mjs";
import { ingestBrew } from "./sources/homebrew.mjs";
import { ingestMaven } from "./sources/maven.mjs";
import { ingestComposer } from "./sources/packagist.mjs";
import { ingestNuget } from "./sources/nuget.mjs";
import { ingestCheat } from "./sources/cheat.mjs";
import { walk } from "../lib/walk.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");

function arg(flag, def) { const i = process.argv.indexOf(flag); return i >= 0 ? process.argv[i + 1] : def; }
const has = (flag) => process.argv.includes(flag);

const CONFIG = arg("--config", join(HERE, "config", "seed.json"));
const OUT = join(REPO, arg("--out", "content"));
const MAX = Number(arg("--max", 200));
const DEPTH = Number(arg("--depth", 2));
const CONCURRENCY = Number(arg("--concurrency", 6));
const CLEAN = has("--clean");
const USE_GITHUB = !has("--no-github");
const WITH_EXAMPLES = !has("--no-examples");
const KNOWLEDGE = has("--knowledge");
const TOKEN = process.env.GITHUB_TOKEN;

const INGESTERS = {
  npm: ingestNpm, pypi: ingestPypi, github: ingestGithub,
  cargo: ingestCrates, go: ingestGo, tldr: ingestTldr,
  gem: ingestGem, brew: ingestBrew, maven: ingestMaven,
  composer: ingestComposer, nuget: ingestNuget, cheat: ingestCheat
};

const C = { g: "\x1b[32m", y: "\x1b[33m", r: "\x1b[31m", c: "\x1b[36m", dim: "\x1b[2m", b: "\x1b[1m", rst: "\x1b[0m" };
const now = new Date().toISOString();

function load() {
  const cfg = JSON.parse(readFileSync(CONFIG, "utf8"));
  const seed = [];
  for (const [registry, names] of Object.entries(cfg.sources ?? {})) {
    if (!INGESTERS[registry]) { console.log(`${C.y}warning:${C.rst} unknown source "${registry}" in config — skipped`); continue; }
    if (registry === "github" && !USE_GITHUB) continue;
    for (const name of names ?? []) seed.push({ registry, name });
  }
  return seed;
}

const key = (it) => `${it.registry}:${it.name}`;

async function main() {
  const store = new Store();
  const visited = new Set();
  let frontier = load().filter((it) => !visited.has(key(it)) && (visited.add(key(it)), true));

  console.log(`\n${C.b}OpenAKP ingestion pipeline${C.rst}`);
  console.log(`${C.dim}config=${CONFIG.replace(REPO + "/", "")}  out=${OUT.replace(REPO + "/", "")}  max=${MAX} depth=${DEPTH} concurrency=${CONCURRENCY}${C.rst}`);
  console.log(`${C.dim}seed: ${frontier.length} packages${USE_GITHUB ? "" : " (github disabled)"}${TOKEN ? " · github token present" : ""}${C.rst}\n`);

  for (let depth = 0; depth <= DEPTH && frontier.length && store.objects.size < MAX; depth++) {
    const budget = MAX - store.objects.size;
    const batch = frontier.slice(0, budget);
    process.stdout.write(`${C.c}● depth ${depth}${C.rst}: processing ${batch.length} source(s)… `);

    const results = await runPool(batch, async (it) => {
      const fn = INGESTERS[it.registry];
      if (!fn) return { skipped: [{ source: key(it), reason: "unknown registry" }] };
      return fn(it.name, { now, token: TOKEN, knowledge: KNOWLEDGE });
    }, CONCURRENCY);

    const nextSet = new Map();
    let added = 0, edges0 = store.edges.size;
    for (const res of results) {
      if (!res || res.error) { store.addSkipped([{ source: "(worker)", reason: res?.error ?? "no result" }]); continue; }
      store.addSkipped(res.skipped);
      for (const o of res.objects ?? []) if (store.addObject(o)) added++;
      for (const e of res.edges ?? []) store.addEdge(e);
      for (const d of res.deps ?? []) {
        const k = key(d);
        if (!visited.has(k)) { visited.add(k); nextSet.set(k, d); }
      }
    }
    console.log(`${C.g}+${added} objects${C.rst}, ${C.g}+${store.edges.size - edges0} edges${C.rst} ${C.dim}(total ${store.objects.size})${C.rst}`);
    frontier = [...nextSet.values()];
  }

  if (WITH_EXAMPLES) foldExamples(store);

  store.write(OUT, { clean: CLEAN });
  report(store);
}

// Merge the curated, hand-authored example corpus (real skills/workflows/
// knowledge + a real verification record) so the content is well-rounded.
function foldExamples(store) {
  const ex = join(REPO, "examples");
  let objs = 0, edges = 0, verifs = 0;
  for (const f of walk(join(ex, "objects"), ".json")) {
    try { if (store.addObject(JSON.parse(readFileSync(f, "utf8")))) objs++; } catch { /* skip */ }
  }
  for (const f of walk(join(ex, "relationships"), ".json")) {
    try { for (const e of JSON.parse(readFileSync(f, "utf8"))) { store.addEdge(e); edges++; } } catch { /* skip */ }
  }
  if (existsSync(join(ex, "verification"))) for (const f of walk(join(ex, "verification"), ".json")) {
    try { store.addVerification(JSON.parse(readFileSync(f, "utf8"))); verifs++; } catch { /* skip */ }
  }
  console.log(`${C.c}● examples${C.rst}: folded ${C.g}+${objs} objects${C.rst}, +${edges} edges, +${verifs} verification record(s)`);
}

function report(store) {
  const c = store.counts();
  const unresolved = store.unresolvedTargets();
  console.log(`\n${C.b}Ingested${C.rst} → ${OUT.replace(REPO + "/", "")}`);
  console.log(`  capabilities ${c.capability}`);
  console.log(`  skills       ${c.skill}`);
  console.log(`  workflows    ${c.workflow}`);
  console.log(`  knowledge    ${c.knowledge}`);
  console.log(`  ${C.dim}─────────────${C.rst}`);
  console.log(`  objects      ${C.b}${store.objects.size}${C.rst}`);
  console.log(`  edges        ${C.b}${store.edges.size}${C.rst} ${C.dim}depends_on relationships${C.rst}`);
  console.log(`  unresolved   ${unresolved.size} ${C.dim}edge target(s) not yet ingested (expand --depth/--max to resolve)${C.rst}`);
  if (store.dropped.length) {
    console.log(`\n  ${C.y}dropped ${store.dropped.length}${C.rst} (failed validation):`);
    for (const d of store.dropped.slice(0, 8)) console.log(`    ${C.dim}${d.id}: ${d.error}${C.rst}`);
  }
  if (store.skipped.length) {
    console.log(`\n  ${C.y}skipped ${store.skipped.length}${C.rst} (source unavailable / rate-limited):`);
    for (const s of store.skipped.slice(0, 8)) console.log(`    ${C.dim}${s.source}: ${s.reason}${C.rst}`);
    if (store.skipped.length > 8) console.log(`    ${C.dim}… and ${store.skipped.length - 8} more${C.rst}`);
  }
  console.log(`\n${C.g}Done.${C.rst} Serve it: ${C.c}node registry/server.mjs --root content${C.rst}  ·  validate: ${C.c}node tools/validate.mjs content${C.rst}\n`);
}

main().catch((e) => { console.error(`${C.r}pipeline error:${C.rst} ${e.stack}`); process.exit(1); });
