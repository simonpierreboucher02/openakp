// Ingest a real Rust crate → an OpenAKP Capability object + real depends_on edges.
// Source of truth: crates.io API (a descriptive User-Agent is required & sent).
import { fetchJson } from "../lib/http.mjs";
import { semver, freshness, logScore } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "io.crates";
const GEN = "openakp/pipeline-crates@0.1.0";

export async function ingestCrates(name, { now } = {}) {
  const meta = await fetchJson(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`);
  if (!meta.ok) return { skipped: [{ source: `cargo:${name}`, reason: meta.error }] };
  const crate = meta.data.crate ?? {};
  const version = semver(crate.max_stable_version || crate.newest_version || crate.max_version);
  const slug = slugify(crate.name || name);
  const versions = meta.data.versions ?? [];
  const license = versions.find((v) => v.num === (crate.max_stable_version || crate.newest_version))?.license || versions[0]?.license || "proprietary";

  // Real normal (non-dev/build) dependencies of the resolved version.
  let deps = [];
  const verNum = crate.max_stable_version || crate.newest_version || crate.max_version;
  if (verNum) {
    const dres = await fetchJson(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}/${verNum}/dependencies`, { retries: 1 });
    if (dres.ok) deps = (dres.data.dependencies ?? []).filter((d) => d.kind === "normal" && !d.optional).map((d) => d.crate_id);
  }
  deps = [...new Set(deps)];

  const scores = { confidence: 0.6 };
  const fr = freshness(crate.updated_at);
  if (fr != null) scores.freshness = fr;
  if (typeof crate.downloads === "number") { scores.community = logScore(crate.downloads, 7); scores.reputation = logScore(crate.downloads, 7); }

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slug}@${version}`,
    type: "capability",
    name: crate.name || name,
    slug,
    version,
    summary: (crate.description ?? `${name} — a Rust crate.`).slice(0, 280),
    publisher: { domain: "crates.io", name: "crates.io" },
    license,
    created: crate.created_at,
    updated: crate.updated_at,
    tags: [...new Set(["cargo", "rust", ...(crate.keywords ?? meta.data.keywords?.map((k) => k.keyword) ?? []).map(slugify)].filter(Boolean))].slice(0, 32),
    provider: { name: crate.name || name, kind: "library", url: crate.homepage || crate.documentation || undefined, repository: crate.repository || undefined },
    interface: "library",
    installation: { manager: "cargo", package: name, command: `cargo add ${name}` },
    metrics: typeof crate.downloads === "number" ? { downloads: crate.downloads } : {},
    scores
  }, { generator: GEN, sources: [{ title: name, url: `https://crates.io/crates/${name}` }], now });

  const edges = deps.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: "Cargo.toml dependencies", url: `https://crates.io/crates/${name}` }
  }));

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "cargo", name: d })) };
}
