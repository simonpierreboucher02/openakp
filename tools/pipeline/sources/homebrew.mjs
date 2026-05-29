// Ingest a real Homebrew formula → an OpenAKP Capability object + real depends_on edges.
// Source of truth: formulae.brew.sh JSON API.
import { fetchJson } from "../lib/http.mjs";
import { semver } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "sh.brew";
const GEN = "openakp/pipeline-homebrew@0.1.0";

export async function ingestBrew(name, { now } = {}) {
  const meta = await fetchJson(`https://formulae.brew.sh/api/formula/${encodeURIComponent(name)}.json`);
  if (!meta.ok) return { skipped: [{ source: `brew:${name}`, reason: meta.error }] };
  const f = meta.data;
  const version = semver(f.versions?.stable);
  const slug = slugify(f.name || name);
  const deps = [...new Set((f.dependencies ?? []).filter(Boolean))];

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slug}@${version}`,
    type: "capability",
    name: f.name || name,
    slug,
    version,
    summary: (f.desc ?? `${name} — a Homebrew formula.`).slice(0, 280),
    publisher: { domain: "brew.sh", name: "Homebrew" },
    license: f.license || "proprietary",
    tags: ["homebrew", "macos", "cli"],
    provider: { name: f.full_name || f.name || name, kind: "tool", url: f.homepage || undefined },
    interface: "cli",
    installation: { manager: "brew", package: name, command: `brew install ${name}` },
    scores: { confidence: 0.6 }
  }, { generator: GEN, sources: [{ title: name, url: `https://formulae.brew.sh/formula/${name}` }], now });

  const edges = deps.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: "formula dependencies", url: `https://formulae.brew.sh/formula/${name}` }
  }));

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "brew", name: d })) };
}
