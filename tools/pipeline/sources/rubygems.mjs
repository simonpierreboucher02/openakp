// Ingest a real RubyGems gem → an OpenAKP Capability object + real depends_on edges.
// Source of truth: rubygems.org API (one call also returns runtime dependencies).
import { fetchJson } from "../lib/http.mjs";
import { semver, freshness, logScore } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "org.rubygems";
const GEN = "openakp/pipeline-rubygems@0.1.0";

export async function ingestGem(name, { now } = {}) {
  const meta = await fetchJson(`https://rubygems.org/api/v1/gems/${encodeURIComponent(name)}.json`);
  if (!meta.ok) return { skipped: [{ source: `gem:${name}`, reason: meta.error }] };
  const g = meta.data;
  const version = semver(g.version);
  const slug = slugify(g.name || name);
  const deps = [...new Set((g.dependencies?.runtime ?? []).map((d) => d.name).filter(Boolean))];

  const scores = { confidence: 0.6 };
  const fr = freshness(g.version_created_at);
  if (fr != null) scores.freshness = fr;
  if (typeof g.downloads === "number") { scores.community = logScore(g.downloads, 8); scores.reputation = logScore(g.downloads, 8); }

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slug}@${version}`,
    type: "capability",
    name: g.name || name,
    slug,
    version,
    summary: (g.info ?? `${name} — a Ruby gem.`).slice(0, 280),
    publisher: { domain: "rubygems.org", name: "RubyGems" },
    license: (Array.isArray(g.licenses) && g.licenses[0]) || "proprietary",
    updated: g.version_created_at,
    tags: ["rubygems", "ruby"],
    provider: { name: g.name || name, kind: "library", url: g.homepage_uri || g.project_uri || undefined, repository: g.source_code_uri || undefined },
    interface: "library",
    installation: { manager: "gem", package: name, command: `gem install ${name}` },
    metrics: typeof g.downloads === "number" ? { downloads: g.downloads } : {},
    scores
  }, { generator: GEN, sources: [{ title: name, url: `https://rubygems.org/gems/${name}` }], now });

  const edges = deps.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: "gem runtime dependencies", url: `https://rubygems.org/gems/${name}` }
  }));

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "gem", name: d })) };
}
