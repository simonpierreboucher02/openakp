// OpenAKP reference registry — implements the v0.1 read API (spec/07-registry.md)
// over node:http with zero dependencies. Ingests a workspace of objects, indexes
// them for search, aggregates the cross-object graph, and mirrors verification
// records.
//
//   node registry/server.mjs [--root <dir>] [--port 8787]
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { loadWorkspace, resolve as resolveAkid, counts, qualityScore, digestOf } from "../tools/lib/workspace.mjs";
import { buildAjv, SCHEMA_BY_TYPE } from "../tools/lib/schemas.mjs";
import { walk } from "../tools/lib/walk.mjs";
import { baseAkidOf } from "./lib/util.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

// Merge several loaded workspaces into one (dedupe objects by AKID, edges by
// from|type|to). Lets the registry serve content assembled from many generators.
function mergeWorkspaces(list) {
  if (list.length === 1) return list[0];
  const byId = new Map(), byBase = new Map(), nodes = new Map();
  const edges = []; const seenEdge = new Set();
  for (const ws of list) {
    for (const o of ws.objects) {
      if (byId.has(o.id)) continue;
      byId.set(o.id, o);
      const base = o.id.replace(/@[^@#]*$/, "").replace(/#.*$/, "");
      if (!byBase.has(base)) byBase.set(base, []);
      byBase.get(base).push(o);
    }
    for (const e of ws.edges) { const k = `${e.from}|${e.type}|${e.to}`; if (!seenEdge.has(k)) { seenEdge.add(k); edges.push(e); } }
  }
  const objects = [...byId.values()];
  for (const o of objects) nodes.set(o.id, { id: o.id, type: o.type, name: o.name, resolved: true });
  for (const e of edges) for (const ref of [e.from, e.to]) if (!nodes.has(ref)) nodes.set(ref, { id: ref, type: null, name: null, resolved: false });
  return { root: list.map((w) => w.root).join(","), objects, edges, byId, byBase, nodes };
}

export function createRegistry({ root, roots } = {}) {
  const rootList = (roots && roots.length ? roots : [root ?? join(REPO, "examples")]);
  const ws = mergeWorkspaces(rootList.map((r) => loadWorkspace(r)));
  const ajv = buildAjv();

  // Load verification records (across all roots), grouped by base AKID.
  const vById = new Map();
  for (const r of rootList) {
    const vDir = join(r, "verification");
    if (!existsSync(vDir)) continue;
    for (const f of walk(vDir, ".json")) {
      try {
        const rec = JSON.parse(readFileSync(f, "utf8"));
        if (!rec.subject) continue;
        const key = baseAkidOf(rec.subject);
        if (!vById.has(key)) vById.set(key, []);
        vById.get(key).push(rec);
      } catch { /* skip */ }
    }
  }

  const summary = (o) => ({
    id: o.id,
    type: o.type,
    name: o.name,
    summary: o.summary ?? null,
    version: o.version,
    publisher: o.publisher?.domain ?? null,
    tags: o.tags ?? [],
    scores: o.scores ?? {},
    quality: qualityScore(o.scores),
    digest: o.digest ?? digestOf(o)
  });

  const clean = (o) => { const { __file, ...rest } = o; return rest; };

  function doSearch({ q = "", type, tag, publisher, limit = 20, cursor = 0 }) {
    const query = q.toLowerCase().trim();
    let items = ws.objects.map((o) => {
      const name = (o.name ?? "").toLowerCase();
      const hay = `${o.id} ${name} ${o.summary ?? ""} ${(o.tags ?? []).join(" ")}`.toLowerCase();
      let rel = 0;
      if (!query) rel = 1;
      else {
        for (const term of query.split(/\s+/)) if (hay.includes(term)) rel++;
        // boost name matches so exact/prefix names outrank incidental substring hits
        if (name === query) rel += 100;
        else if (name.startsWith(query)) rel += 12;
        else if (name.includes(query)) rel += 3;
      }
      return { o, rel, quality: qualityScore(o.scores) ?? 0 };
    }).filter((x) => x.rel > 0);
    if (type) items = items.filter((x) => x.o.type === type);
    if (tag) items = items.filter((x) => (x.o.tags ?? []).includes(tag));
    if (publisher) items = items.filter((x) => x.o.publisher?.domain === publisher);
    items.sort((a, b) => b.rel - a.rel || b.quality - a.quality);
    const start = Number(cursor) || 0;
    const lim = Math.min(Number(limit) || 20, 100);
    const page = items.slice(start, start + lim);
    const next = start + lim < items.length ? String(start + lim) : undefined;
    return { results: page.map((x) => summary(x.o)), total: items.length, cursor: next };
  }

  // Graph traversal in BASE-AKID space (version-stripped) so reverse edges match:
  // edges are stored with version-less `to` targets, while objects are versioned.
  function doGraph(akid, { edge, direction = "out", depth = 1 }) {
    const obj = resolveAkid(ws, akid);
    const focal = baseAkidOf(obj ? obj.id : akid);
    const maxDepth = Math.min(Number(depth) || 1, 5);
    const nodeBases = new Set([focal]);
    const edges = [];
    const seenEdge = new Set();
    let frontier = [focal];
    for (let d = 0; d < maxDepth; d++) {
      const next = [];
      for (const b of frontier) {
        for (const e of ws.edges) {
          if (edge && e.type !== edge) continue;
          const ef = baseAkidOf(e.from), et = baseAkidOf(e.to);
          const isOut = ef === b, isIn = et === b;
          const match = direction === "out" ? isOut : direction === "in" ? isIn : (isOut || isIn);
          if (!match) continue;
          const k = `${ef}|${e.type}|${et}`;
          if (!seenEdge.has(k)) { seenEdge.add(k); edges.push({ from: ef, type: e.type, to: et, weight: e.weight ?? null }); }
          const other = ef === b ? et : ef;
          if (!nodeBases.has(other)) { nodeBases.add(other); next.push(other); }
        }
      }
      frontier = next;
    }
    const nodes = [...nodeBases].map((b) => {
      const o = ws.byBase.get(b)?.[0];
      return o ? { id: o.id, type: o.type, name: o.name, resolved: true } : { id: b, type: null, name: null, resolved: false };
    });
    return { root: focal, nodes, edges };
  }

  function doVerification(akid) {
    const recs = (vById.get(baseAkidOf(akid)) ?? []).slice().sort((a, b) => (b.ranAt ?? "").localeCompare(a.ranAt ?? ""));
    let num = 0, den = 0, runs = 0;
    for (const r of recs) {
      const n = r.sampleSize ?? 1;
      const pass = r.successes ?? (r.outcome === "passed" ? n : 0);
      num += pass; den += n; runs += n;
    }
    return { records: recs, aggregate: { verification: den ? num / den : null, runs } };
  }

  // All verification records (the global feed), newest first, with the subject's name attached.
  function allVerifications() {
    const out = [];
    for (const recs of vById.values()) {
      for (const r of recs) {
        const subj = resolveAkid(ws, r.subject);
        const n = r.sampleSize ?? 1;
        const pass = r.successes ?? (r.outcome === "passed" ? n : 0);
        out.push({
          subject: r.subject,
          name: subj?.name ?? r.subject,
          outcome: r.outcome,
          ranAt: r.ranAt ?? null,
          runs: n,
          successes: pass,
          rate: n ? pass / n : null
        });
      }
    }
    return out.sort((a, b) => (b.ranAt ?? "").localeCompare(a.ranAt ?? ""));
  }

  // Real aggregate statistics for this registry — no fabricated numbers.
  function doStats() {
    const c = counts(ws);
    const publishers = new Set(ws.objects.map((o) => o.publisher?.domain).filter(Boolean));
    const verifs = allVerifications();
    const runs = verifs.reduce((s, v) => s + v.runs, 0);
    const successes = verifs.reduce((s, v) => s + v.successes, 0);
    return {
      akp: "0.1",
      counts: c,
      objects: ws.objects.length,
      publishers: publishers.size,
      verification: {
        records: verifs.length,
        runs,
        successes,
        rate: runs ? successes / runs : null
      }
    };
  }

  // Skills, enriched for display (goal, step count, tools) — powers the homepage's
  // live skills gallery.
  function doSkills({ q = "", limit = 12 } = {}) {
    const query = q.toLowerCase().trim();
    let skills = ws.objects.filter((o) => o.type === "skill");
    if (query) skills = skills.filter((o) => `${o.name} ${o.summary ?? ""} ${(o.tags ?? []).join(" ")}`.toLowerCase().includes(query));
    skills = skills
      .map((o) => ({
        id: o.id,
        name: o.name,
        summary: o.summary ?? null,
        goal: o.goal ?? null,
        steps: Array.isArray(o.steps) ? o.steps.length : 0,
        tools: o.environment?.tools ?? [],
        tags: o.tags ?? [],
        publisher: o.publisher?.domain ?? null,
        riskLevel: o.riskLevel ?? null,
        quality: qualityScore(o.scores)
      }))
      .sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0))
      .slice(0, Math.min(Number(limit) || 12, 100));
    return { count: skills.length, skills };
  }

  function ingest(obj) {
    const schemaId = SCHEMA_BY_TYPE[obj?.type];
    if (!schemaId) return { ok: false, error: `unknown type: ${obj?.type}` };
    const validate = ajv.getSchema(schemaId);
    if (!validate(obj)) return { ok: false, error: validate.errors?.[0]?.message ?? "invalid object" };
    obj.__file = "(ingested)";
    // upsert
    const existingIdx = ws.objects.findIndex((o) => o.id === obj.id);
    if (existingIdx >= 0) ws.objects[existingIdx] = obj; else ws.objects.push(obj);
    ws.byId.set(obj.id, obj);
    return { ok: true, summary: summary(obj) };
  }

  function manifest() {
    return {
      akp: "0.1",
      publisher: { domain: "registry.openakp.org", name: "OpenAKP Reference Registry" },
      namespace: "org.openakp.registry",
      updated: ws.objects[0]?.updated ?? "1970-01-01T00:00:00Z",
      description: "Reference OpenAKP registry indexing the local workspace.",
      counts: counts(ws),
      catalog: "/v0/catalog",
      endpoints: { object: "/v0/objects/{akid}", search: "/v0/search", graph: "/v0/graph" }
    };
  }

  // --- HTTP routing ---------------------------------------------------------
  const server = http.createServer((req, res) => {
    const send = (code, body) => {
      const json = JSON.stringify(body);
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization"
      });
      res.end(json);
    };
    if (req.method === "OPTIONS") return send(204, {});

    let url;
    try { url = new URL(req.url, "http://localhost"); } catch { return send(400, { error: "bad url" }); }
    const path = url.pathname;
    const qp = Object.fromEntries(url.searchParams);

    try {
      if (path === "/" || path === "/v0") return send(200, { name: "OpenAKP Registry", akp: "0.1", endpoints: manifest().endpoints, counts: counts(ws) });
      if (path === "/.well-known/openakp.json") return send(200, manifest());
      if (path === "/v0/catalog") return send(200, { akp: "0.1", count: ws.objects.length, objects: ws.objects.map(summary) });
      if (path === "/v0/stats") return send(200, doStats());
      if (path === "/v0/verifications") return send(200, { records: allVerifications() });
      if (path === "/v0/skills") return send(200, doSkills(qp));
      if (path === "/v0/search") return send(200, doSearch(qp));

      let m;
      if ((m = path.match(/^\/v0\/objects\/(.+)$/))) {
        if (req.method === "GET") {
          const akid = decodeURIComponent(m[1]);
          const obj = resolveAkid(ws, akid);
          return obj ? send(200, clean(obj)) : send(404, { error: `not found: ${akid}` });
        }
      }
      if (path === "/v0/objects" && req.method === "POST") {
        if (!req.headers.authorization) return send(401, { error: "publishing requires Authorization" });
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
          let obj;
          try { obj = JSON.parse(raw); } catch { return send(400, { error: "invalid JSON" }); }
          const r = ingest(obj);
          return r.ok ? send(201, r.summary) : send(422, { error: r.error });
        });
        return;
      }
      if ((m = path.match(/^\/v0\/graph\/(.+)$/))) return send(200, doGraph(decodeURIComponent(m[1]), qp));
      if ((m = path.match(/^\/v0\/verification\/(.+)$/))) return send(200, doVerification(decodeURIComponent(m[1])));

      return send(404, { error: `no route: ${path}` });
    } catch (e) {
      return send(500, { error: e.message });
    }
  });

  return { server, ws, manifest, doSearch, doGraph, doVerification, doStats, doSkills, allVerifications, ingest };
}

// --- CLI entry ---------------------------------------------------------------
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const get = (flag, def) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : def; };
  const port = Number(get("--port", process.env.PORT ?? 8787));
  // collect every --root (repeatable) and any comma-separated lists
  const roots = [];
  args.forEach((a, i) => { if (a === "--root" && args[i + 1]) roots.push(...args[i + 1].split(",")); });
  const { server, ws } = createRegistry(roots.length ? { roots } : {});
  server.listen(port, () => {
    console.log(`OpenAKP registry on http://localhost:${port}  (${ws.objects.length} objects, ${ws.edges.length} edges)`);
    console.log(`  GET /v0/search?q=docker   /v0/objects/{akid}   /v0/graph/{akid}   /v0/verification/{akid}`);
  });
}
