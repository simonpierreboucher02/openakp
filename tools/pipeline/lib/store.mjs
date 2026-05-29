// Collects ingested objects + edges, gates them through schema validation,
// dedupes, and writes a registry-ready workspace (objects/, relationships/,
// .well-known/openakp.json).
import { writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { validateObject } from "../../generate/_emit.mjs";
import { parseAkid } from "../../lib/akid.mjs";

export class Store {
  constructor() {
    this.objects = new Map();   // id -> object
    this.edges = new Map();     // from|type|to -> edge
    this.verifications = [];     // verification records (copied through verbatim)
    this.dropped = [];          // {id, error}
    this.skipped = [];          // {source, reason}
  }

  addVerification(rec) { if (rec?.subject && rec?.outcome) this.verifications.push(rec); }

  addObject(obj) {
    const { ok, errors } = validateObject(obj);
    if (!ok) { this.dropped.push({ id: obj?.id ?? "(no id)", error: errors?.[0]?.message ?? "invalid" }); return false; }
    const existing = this.objects.get(obj.id);
    if (existing) return false; // first wins (same id+version is immutable)
    this.objects.set(obj.id, obj);
    return true;
  }

  addEdge(e) {
    if (!e?.from || !e?.to || !e?.type) return;
    const k = `${e.from}|${e.type}|${e.to}`;
    if (!this.edges.has(k)) this.edges.set(k, e);
  }

  addSkipped(list) { if (list) this.skipped.push(...list); }

  counts() {
    const c = { knowledge: 0, skill: 0, workflow: 0, capability: 0, relationship: this.edges.size };
    for (const o of this.objects.values()) c[o.type] = (c[o.type] ?? 0) + 1;
    return c;
  }

  // edge targets (base id) with no corresponding published object
  unresolvedTargets() {
    const base = (id) => { try { const p = parseAkid(id); return `akp:${p.namespace}:${p.type}:${p.name}`; } catch { return id.split("@")[0]; } };
    const haveBase = new Set([...this.objects.keys()].map(base));
    const missing = new Set();
    for (const e of this.edges.values()) if (!haveBase.has(base(e.to))) missing.add(base(e.to));
    return missing;
  }

  write(outDir, { clean = false } = {}) {
    if (clean && existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
    const objDir = join(outDir, "objects");
    for (const o of this.objects.values()) {
      const { __file, ...rest } = o;
      const p = parseAkid(o.id);
      const dir = join(objDir, o.type);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${p.namespace.replace(/\./g, "_")}__${p.name}.json`);
      writeFileSync(file, JSON.stringify(rest, null, 2) + "\n");
    }
    // relationships
    const relDir = join(outDir, "relationships");
    mkdirSync(relDir, { recursive: true });
    writeFileSync(join(relDir, "edges.json"), JSON.stringify([...this.edges.values()], null, 2) + "\n");
    // verification records
    if (this.verifications.length) {
      const vDir = join(outDir, "verification");
      mkdirSync(vDir, { recursive: true });
      this.verifications.forEach((rec, i) => {
        const subj = (rec.subject || `rec-${i}`).replace(/[^a-z0-9]+/gi, "_");
        writeFileSync(join(vDir, `${subj}.${i}.json`), JSON.stringify(rec, null, 2) + "\n");
      });
    }
    // manifest
    const wk = join(outDir, ".well-known");
    mkdirSync(wk, { recursive: true });
    const publishers = new Set([...this.objects.values()].map((o) => o.publisher?.domain).filter(Boolean));
    writeFileSync(join(wk, "openakp.json"), JSON.stringify({
      akp: "0.1",
      publisher: { domain: "registry.openakp.org", name: "OpenAKP Reference Registry" },
      namespace: "org.openakp.registry",
      updated: new Date().toISOString(),
      description: `Ingested OpenAKP content from ${publishers.size} source registries.`,
      counts: this.counts(),
      catalog: "/v0/catalog",
      endpoints: { object: "/v0/objects/{akid}", search: "/v0/search", graph: "/v0/graph" }
    }, null, 2) + "\n");
  }
}
