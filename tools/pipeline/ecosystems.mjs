#!/usr/bin/env node
// Ingest via ecosyste.ms — one uniform API across 100+ package registries. We
// target ecosystems NOT covered by our dedicated ingesters (hex, pub/Dart,
// CRAN/R, CPAN/Perl, Hackage/Haskell, Clojars, CocoaPods, conda), fetch the most
// downloaded packages per registry, build Capability objects, and mine real
// depends_on edges from each package's latest version.
//
//   node tools/pipeline/ecosystems.mjs [--registries a,b] [--limit N] [--out dir]
//                                      [--concurrency N] [--no-deps]
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson } from "./lib/http.mjs";
import { runPool } from "./lib/pool.mjs";
import { Store } from "./lib/store.mjs";
import { semver, freshness, logScore, hostToNamespace } from "./lib/util.mjs";
import { slugify, finalize } from "../generate/_emit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const arg = (f, d) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : d; };
const has = (f) => process.argv.includes(f);

const API = "https://packages.ecosyste.ms/api/v1";
const DEFAULT_REGISTRIES = ["hex.pm", "pub.dev", "cran.r-project.org", "metacpan.org", "hackage.haskell.org", "clojars.org", "cocoapods.org", "conda-forge.org"];
const REGISTRIES = (arg("--registries", DEFAULT_REGISTRIES.join(","))).split(",").map((s) => s.trim()).filter(Boolean);
const LIMIT = Number(arg("--limit", 400));        // per registry
const OUT = join(REPO, arg("--out", "content-eco"));
const CONC = Number(arg("--concurrency", 8));
const WITH_DEPS = !has("--no-deps");
const GEN = "openakp/ecosystems@0.1.0";
const now = new Date().toISOString();
const C = { g: "\x1b[32m", y: "\x1b[33m", c: "\x1b[36m", dim: "\x1b[2m", b: "\x1b[1m", rst: "\x1b[0m" };

async function collectPackages(registry) {
  const out = [];
  for (let page = 1; out.length < LIMIT; page++) {
    const r = await fetchJson(`${API}/registries/${encodeURIComponent(registry)}/packages?per_page=100&page=${page}&sort=downloads&order=desc`);
    if (!r.ok || !Array.isArray(r.data) || r.data.length === 0) break;
    out.push(...r.data);
    if (r.data.length < 100) break;
  }
  return out.slice(0, LIMIT);
}

function buildCapability(registry, ns, p) {
  const version = semver(p.latest_release_number || "0.0.0");
  const slug = slugify(p.name);
  if (!slug) return null;
  const scores = { confidence: 0.6 };
  const fr = freshness(p.latest_release_published_at); if (fr != null) scores.freshness = fr;
  if (typeof p.downloads === "number" && p.downloads > 0) { scores.community = logScore(p.downloads, 9); scores.reputation = logScore(p.downloads, 9); }
  const metrics = {};
  if (typeof p.downloads === "number") metrics.downloads = p.downloads;
  if (typeof p.dependent_packages_count === "number") metrics.dependents = p.dependent_packages_count;
  return finalize({
    akp: "0.1",
    id: `akp:${ns}:capability:${slug}@${version}`,
    type: "capability",
    name: p.name,
    slug,
    version,
    summary: (p.description || `${p.name} — a ${p.ecosystem} package.`).slice(0, 280),
    publisher: { domain: registry.replace(/^https?:\/\//, ""), name: registry },
    license: (Array.isArray(p.normalized_licenses) && p.normalized_licenses[0]) || "proprietary",
    created: p.first_release_published_at || undefined,
    updated: p.latest_release_published_at || undefined,
    tags: [...new Set([p.ecosystem, ...((p.keywords_array || []).map(slugify))].filter(Boolean))].slice(0, 32),
    provider: { name: p.name, kind: "library", url: p.homepage || p.documentation_url || undefined, repository: p.repository_url || undefined },
    interface: "library",
    ...(p.install_command ? { installation: { manager: p.ecosystem, package: p.name, command: p.install_command } } : {}),
    metrics,
    scores
  }, { generator: GEN, sources: [{ title: p.name, url: p.registry_url || `https://${registry}` }], now });
}

async function main() {
  console.log(`\n${C.b}ecosyste.ms ingestion${C.rst} ${C.dim}(${REGISTRIES.length} registries × up to ${LIMIT}, deps=${WITH_DEPS})${C.rst}\n`);
  const store = new Store();

  for (const registry of REGISTRIES) {
    const ns = hostToNamespace(registry);
    if (!ns) { store.addSkipped([{ source: registry, reason: "cannot derive namespace" }]); continue; }
    const pkgs = await collectPackages(registry);
    if (!pkgs.length) { console.log(`  ${C.y}${registry}${C.rst}: no packages`); store.addSkipped([{ source: registry, reason: "no packages" }]); continue; }

    let added = 0;
    const built = [];
    for (const p of pkgs) {
      const obj = buildCapability(registry, ns, p);
      if (obj && store.addObject(obj)) { added++; built.push({ p, obj }); }
    }

    // mine real depends_on edges from each package's latest version
    let edges0 = store.edges.size;
    if (WITH_DEPS) {
      await runPool(built, async ({ p, obj }) => {
        if (!p.latest_version_url) return;
        const v = await fetchJson(p.latest_version_url, { retries: 1 });
        if (!v.ok || !Array.isArray(v.data?.dependencies)) return;
        for (const d of v.data.dependencies) {
          if (d.kind && d.kind !== "runtime" && d.kind !== "normal") continue;
          const dn = d.package_name; if (!dn) continue;
          store.addEdge({ type: "depends_on", from: obj.id, to: `akp:${ns}:capability:${slugify(dn)}`, weight: 0.7, evidence: { title: `${p.ecosystem} dependency`, url: p.registry_url } });
        }
      }, CONC);
    }
    console.log(`  ${C.g}${registry.padEnd(24)}${C.rst} +${String(added).padStart(4)} caps, +${store.edges.size - edges0} edges ${C.dim}(ns ${ns})${C.rst}`);
  }

  store.write(OUT, { clean: true });
  const c = store.counts();
  console.log(`\n${C.b}Ingested via ecosyste.ms${C.rst} → ${arg("--out", "content-eco")}`);
  console.log(`  capabilities ${c.capability.toLocaleString()}`);
  console.log(`  edges        ${C.b}${store.edges.size.toLocaleString()}${C.rst} ${C.dim}real depends_on${C.rst}`);
  if (store.dropped.length) console.log(`  ${C.y}dropped ${store.dropped.length}${C.rst}`);
  if (store.skipped.length) console.log(`  ${C.y}skipped ${store.skipped.length}${C.rst}: ${store.skipped.slice(0, 5).map((s) => s.source).join(", ")}`);
  console.log(`\n${C.g}Done.${C.rst} Serve with: ${C.c}npm run registry:full${C.rst} (add --root ${arg("--out", "content-eco")})\n`);
}

main().catch((e) => { console.error("ecosystems error:", e.stack); process.exit(1); });
