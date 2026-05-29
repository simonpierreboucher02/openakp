#!/usr/bin/env node
// Build the catalog index, graph edges, and recomputed manifest counts from a
// directory of objects. Emits to examples/dist/ by default.
//
// Usage:
//   node tools/build-catalog.mjs            # build into examples/dist/
//   node tools/build-catalog.mjs --check    # verify manifest counts match; nonzero exit on drift
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/schemas.mjs";
import { walk } from "./lib/walk.mjs";
import { parseAkid, digestObject } from "./lib/akid.mjs";

const check = process.argv.includes("--check");
const OBJ_DIR = join(ROOT, "examples", "objects");
const REL_DIR = join(ROOT, "examples", "relationships");
const DIST = join(ROOT, "examples", "dist");
const MANIFEST = join(ROOT, "examples", ".well-known", "openakp.json");

const objects = [];
for (const file of walk(OBJ_DIR, ".json")) {
  const obj = JSON.parse(readFileSync(file, "utf8"));
  objects.push(obj);
}

// --- Catalog: compact summaries of every object ---
const catalog = objects
  .map((o) => ({
    id: o.id,
    type: o.type,
    name: o.name,
    summary: o.summary ?? null,
    version: o.version,
    publisher: o.publisher?.domain ?? null,
    tags: o.tags ?? [],
    scores: o.scores ?? {},
    digest: digestObject(o)
  }))
  .sort((a, b) => a.id.localeCompare(b.id));

// --- Graph: edges from inline relationships + standalone edge files ---
const edges = [];
for (const o of objects) {
  for (const r of o.relationships ?? []) {
    edges.push({ from: r.from ?? o.id, to: r.to, type: r.type, weight: r.weight ?? null });
  }
}
for (const file of walk(REL_DIR, ".json")) {
  const arr = JSON.parse(readFileSync(file, "utf8"));
  for (const r of arr) edges.push({ from: r.from, to: r.to, type: r.type, weight: r.weight ?? null });
}
// Dedupe edges by (from,to,type)
const seen = new Set();
const graphEdges = edges.filter((e) => {
  const k = `${e.from}|${e.type}|${e.to}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

// Node set: every AKID referenced anywhere
const nodes = new Map();
for (const o of objects) nodes.set(o.id, { id: o.id, type: o.type, name: o.name, resolved: true });
for (const e of graphEdges) {
  for (const ref of [e.from, e.to]) {
    if (!nodes.has(ref)) {
      const { type } = parseAkid(ref);
      nodes.set(ref, { id: ref, type, name: null, resolved: false });
    }
  }
}

// --- Counts ---
const counts = { knowledge: 0, skill: 0, workflow: 0, capability: 0, relationship: graphEdges.length };
for (const o of objects) counts[o.type] = (counts[o.type] ?? 0) + 1;

const unresolved = [...nodes.values()].filter((n) => !n.resolved);

if (check) {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const mc = manifest.counts ?? {};
  let drift = false;
  for (const k of ["knowledge", "skill", "workflow", "capability"]) {
    if ((mc[k] ?? 0) !== counts[k]) {
      console.error(`✗ manifest count drift: ${k} manifest=${mc[k] ?? 0} actual=${counts[k]}`);
      drift = true;
    }
  }
  if (drift) process.exit(1);
  console.log(`✓ manifest counts match actual objects (${objects.length} objects, ${graphEdges.length} edges)`);
  process.exit(0);
}

if (!existsSync(DIST)) mkdirSync(DIST, { recursive: true });
writeFileSync(join(DIST, "catalog.json"), JSON.stringify({ akp: "0.1", count: catalog.length, objects: catalog }, null, 2));
writeFileSync(
  join(DIST, "graph.json"),
  JSON.stringify({ akp: "0.1", nodes: [...nodes.values()], edges: graphEdges }, null, 2)
);

console.log(`Built catalog: ${catalog.length} objects -> examples/dist/catalog.json`);
console.log(`Built graph:   ${nodes.size} nodes, ${graphEdges.length} edges -> examples/dist/graph.json`);
console.log(`Counts: ${JSON.stringify(counts)}`);
if (unresolved.length) {
  console.log(`Note: ${unresolved.length} referenced object(s) not yet published locally:`);
  for (const n of unresolved) console.log(`  - ${n.id}`);
}
