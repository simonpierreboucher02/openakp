// Ingest a real GitHub repo → an OpenAKP Capability object (+ metrics).
// Source of truth: api.github.com. Set GITHUB_TOKEN to raise the 60/hr limit.
import { fetchJson } from "../lib/http.mjs";
import { freshness, logScore, hostToNamespace } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const GEN = "openakp/pipeline-github@0.1.0";

export async function ingestGithub(fullName, { now, token } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const r = await fetchJson(`https://api.github.com/repos/${fullName}`, { headers });
  if (!r.ok) return { skipped: [{ source: `github:${fullName}`, reason: r.error }] };
  const repo = r.data;

  const homeHost = repo.homepage && /^https?:\/\//.test(repo.homepage)
    ? new URL(repo.homepage).hostname : null;
  const ns = hostToNamespace(homeHost) || `com.github.${slugify(repo.owner.login)}`;
  const slug = slugify(repo.name);
  const license = repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? repo.license.spdx_id : "proprietary";

  const scores = { confidence: 0.6 };
  const fr = freshness(repo.pushed_at);
  if (fr != null) scores.freshness = fr;
  scores.community = logScore(repo.stargazers_count, 6);
  scores.reputation = logScore(repo.stargazers_count, 6);

  const obj = finalize({
    akp: "0.1",
    id: `akp:${ns}:capability:${slug}@0.1.0`,
    type: "capability",
    name: repo.name,
    slug,
    version: "0.1.0",
    summary: (repo.description ?? `${repo.full_name} on GitHub.`).slice(0, 280),
    publisher: { domain: homeHost || "github.com", name: repo.owner.login },
    license,
    created: repo.created_at,
    updated: repo.pushed_at,
    tags: [...new Set([slugify(repo.owner.login), ...(repo.topics ?? []).map(slugify), ...(repo.language ? [slugify(repo.language)] : [])].filter(Boolean))].slice(0, 32),
    provider: { name: repo.full_name, kind: "library", url: repo.homepage || repo.html_url, repository: repo.html_url },
    interface: "library",
    metrics: { stars: repo.stargazers_count, openIssues: repo.open_issues_count },
    scores
  }, { generator: GEN, sources: [{ title: repo.full_name, url: repo.html_url }], now });

  return { objects: [obj], edges: [], deps: [] };
}
