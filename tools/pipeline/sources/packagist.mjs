// Ingest a real Composer package → an OpenAKP Capability object + real depends_on
// edges. Source of truth: packagist.org. Input: "vendor/package".
import { fetchJson } from "../lib/http.mjs";
import { semver, freshness, logScore } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "org.packagist";
const GEN = "openakp/pipeline-packagist@0.1.0";

function pickStable(versions) {
  const keys = Object.keys(versions).filter((k) => /^v?\d+\.\d+/.test(k) && !/dev|alpha|beta|rc/i.test(k));
  if (!keys.length) return null;
  keys.sort((a, b) => semver(b.replace(/^v/, "")).localeCompare(semver(a.replace(/^v/, "")), undefined, { numeric: true }));
  return keys[0];
}

export async function ingestComposer(coord, { now } = {}) {
  if (!coord.includes("/")) return { skipped: [{ source: `composer:${coord}`, reason: "expected vendor/package" }] };
  const meta = await fetchJson(`https://packagist.org/packages/${coord}.json`);
  if (!meta.ok) return { skipped: [{ source: `composer:${coord}`, reason: meta.error }] };
  const p = meta.data.package ?? {};
  const versions = p.versions ?? {};
  const verKey = pickStable(versions) || Object.keys(versions)[0];
  if (!verKey) return { skipped: [{ source: `composer:${coord}`, reason: "no versions" }] };
  const ver = versions[verKey];
  const version = semver(verKey.replace(/^v/, ""));
  const slug = slugify(coord);

  const deps = [...new Set(Object.keys(ver.require ?? {}).filter((d) => d.includes("/") && !/^ext-|^lib-/.test(d)))];
  const downloads = p.downloads?.total;

  const scores = { confidence: 0.6 };
  const fr = freshness(ver.time);
  if (fr != null) scores.freshness = fr;
  if (typeof downloads === "number") { scores.community = logScore(downloads, 8); scores.reputation = logScore(downloads, 8); }

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slug}@${version}`,
    type: "capability",
    name: coord,
    slug,
    version,
    summary: (p.description ?? `${coord} — a Composer package.`).slice(0, 280),
    publisher: { domain: "packagist.org", name: "Packagist" },
    license: (Array.isArray(ver.license) && ver.license[0]) || "proprietary",
    updated: ver.time,
    tags: ["composer", "php"],
    provider: { name: coord, kind: "library", url: p.repository || undefined, repository: p.repository || undefined },
    interface: "library",
    installation: { manager: "composer", package: coord, command: `composer require ${coord}` },
    metrics: typeof downloads === "number" ? { downloads } : {},
    scores
  }, { generator: GEN, sources: [{ title: coord, url: `https://packagist.org/packages/${coord}` }], now });

  const edges = deps.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: "composer.json require", url: `https://packagist.org/packages/${coord}` }
  }));

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "composer", name: d })) };
}
