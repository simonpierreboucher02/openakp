// Load a directory of OpenAKP objects into an in-memory index + graph.
// Shared by the CLI and the catalog builder so they agree on every derived value.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { walk } from "./walk.mjs";
import { parseAkid, digestObject } from "./akid.mjs";

// Default composite ranking weights (spec/05-scoring.md), re-normalized over
// the signals actually present on an object.
export const QUALITY_WEIGHTS = {
  verification: 0.3,
  confidence: 0.25,
  freshness: 0.2,
  executionSuccess: 0.15,
  reputation: 0.07,
  community: 0.03
};

export function qualityScore(scores = {}) {
  let num = 0, den = 0;
  for (const [k, w] of Object.entries(QUALITY_WEIGHTS)) {
    if (typeof scores[k] === "number") { num += w * scores[k]; den += w; }
  }
  return den ? num / den : null;
}

export function loadWorkspace(root) {
  const objDir = join(root, "objects");
  const relDir = join(root, "relationships");

  const objects = [];
  const byId = new Map(); // exact AKID (with @version)
  const byBase = new Map(); // namespace:type:name -> [objects], for version-less resolution

  for (const file of walk(existsSync(objDir) ? objDir : root, ".json")) {
    if (file.includes("/dist/") || file.endsWith("openakp.json")) continue;
    let obj;
    try { obj = JSON.parse(readFileSync(file, "utf8")); } catch { continue; }
    if (!obj || !obj.id || !obj.type || obj.subject !== undefined) continue; // skip non-objects
    obj.__file = file;
    objects.push(obj);
    byId.set(obj.id, obj);
    const p = parseAkid(obj.id);
    const base = `akp:${p.namespace}:${p.type}:${p.name}`;
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(obj);
  }

  // Edges: inline + standalone, deduped by (from,type,to).
  const edges = [];
  const seen = new Set();
  const addEdge = (e) => {
    const k = `${e.from}|${e.type}|${e.to}`;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push(e);
  };
  for (const o of objects) {
    for (const r of o.relationships ?? []) {
      addEdge({ from: r.from ?? o.id, to: r.to, type: r.type, weight: r.weight ?? null });
    }
  }
  if (existsSync(relDir)) {
    for (const file of walk(relDir, ".json")) {
      let arr;
      try { arr = JSON.parse(readFileSync(file, "utf8")); } catch { continue; }
      if (Array.isArray(arr)) for (const r of arr) if (r.from && r.to && r.type) addEdge({ from: r.from, to: r.to, type: r.type, weight: r.weight ?? null });
    }
  }

  // Nodes: every published object + every AKID referenced by an edge.
  const nodes = new Map();
  for (const o of objects) nodes.set(o.id, { id: o.id, type: o.type, name: o.name, resolved: true });
  for (const e of edges) {
    for (const ref of [e.from, e.to]) {
      if (!nodes.has(ref)) {
        let type = null;
        try { type = parseAkid(ref).type; } catch { /* leave null */ }
        nodes.set(ref, { id: ref, type, name: null, resolved: false });
      }
    }
  }

  return { root, objects, edges, byId, byBase, nodes };
}

// Resolve an AKID that may omit @version (returns the highest version).
export function resolve(ws, akid) {
  if (ws.byId.has(akid)) return ws.byId.get(akid);
  let base = akid;
  const at = akid.indexOf("@");
  if (at !== -1) base = akid.slice(0, at);
  const hash = base.indexOf("#");
  if (hash !== -1) base = base.slice(0, hash);
  const candidates = ws.byBase.get(base);
  if (!candidates || !candidates.length) return null;
  return [...candidates].sort((a, b) => cmpSemver(b.version, a.version))[0];
}

export function counts(ws) {
  const c = { knowledge: 0, skill: 0, workflow: 0, capability: 0, relationship: ws.edges.length };
  for (const o of ws.objects) c[o.type] = (c[o.type] ?? 0) + 1;
  return c;
}

export function digestOf(obj) {
  const { __file, ...clean } = obj;
  return digestObject(clean);
}

function cmpSemver(a = "0.0.0", b = "0.0.0") {
  const pa = a.split(/[.-]/).map((x) => (isNaN(+x) ? x : +x));
  const pb = b.split(/[.-]/).map((x) => (isNaN(+x) ? x : +x));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x).localeCompare(String(y));
  }
  return 0;
}
