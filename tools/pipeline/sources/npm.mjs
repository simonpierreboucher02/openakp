// Ingest a real npm package → an OpenAKP Capability object + real depends_on edges.
// Source of truth: registry.npmjs.org (metadata) + api.npmjs.org (downloads).
import { fetchJson } from "../lib/http.mjs";
import { semver, freshness, logScore } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "org.npmjs"; // npmjs.org's view; provenance = generated (not first-party)
const GEN = "openakp/pipeline-npm@0.1.0";

function repoUrl(repository) {
  if (!repository) return undefined;
  const u = typeof repository === "string" ? repository : repository.url;
  if (!u) return undefined;
  return u.replace(/^git\+/, "").replace(/^git:\/\//, "https://").replace(/\.git$/, "");
}

export async function ingestNpm(name, { now } = {}) {
  const meta = await fetchJson(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}`);
  if (!meta.ok) return { skipped: [{ source: `npm:${name}`, reason: meta.error }] };
  const doc = meta.data;
  const latestTag = doc["dist-tags"]?.latest;
  const v = doc.versions?.[latestTag] ?? {};
  const version = semver(latestTag);
  const slug = slugify(name);
  const updated = doc.time?.modified;

  // Real weekly downloads (best-effort; absence is honest, not faked).
  let downloads = null;
  const dl = await fetchJson(`https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(name).replace("%40", "@")}`, { retries: 1 });
  if (dl.ok && typeof dl.data?.downloads === "number") downloads = dl.data.downloads;

  const deps = Object.keys(v.dependencies ?? {});
  const license = typeof v.license === "string" ? v.license : (v.license?.type ?? doc.license ?? "proprietary");

  const scores = {};
  const fr = freshness(updated);
  if (fr != null) scores.freshness = fr;
  scores.confidence = 0.6;
  if (downloads != null) { scores.community = logScore(downloads, 7); scores.reputation = logScore(downloads, 7); }

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slug}@${version}`,
    type: "capability",
    name,
    slug,
    version,
    summary: (doc.description ?? `${name} — an npm package.`).slice(0, 280),
    publisher: { domain: "npmjs.org", name: "npm" },
    license,
    created: doc.time?.created,
    updated,
    tags: dedupeTags(["npm", "javascript", ...(doc.keywords ?? []).map(slugify)]),
    provider: {
      name,
      kind: "library",
      url: doc.homepage || undefined,
      repository: repoUrl(doc.repository)
    },
    interface: "library",
    installation: { manager: "npm", package: name, command: `npm install ${name}` },
    metrics: downloads != null ? { downloads } : {},
    scores
  }, { generator: GEN, sources: [{ title: name, url: `https://www.npmjs.com/package/${name}` }], now });

  const edges = deps.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: "package.json dependencies", url: `https://www.npmjs.com/package/${name}` }
  }));

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "npm", name: d })) };
}

function dedupeTags(tags) {
  return [...new Set(tags.filter(Boolean))].slice(0, 32);
}
