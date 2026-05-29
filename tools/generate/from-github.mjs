#!/usr/bin/env node
// Generate a Capability object (and optionally a Knowledge object) from a public
// GitHub repository. Uses the GitHub REST API; set GITHUB_TOKEN to raise limits.
//
// Usage:
//   node tools/generate/from-github.mjs <owner>/<repo> [--out <file>] [--knowledge]
//   node tools/generate/from-github.mjs vercel/next.js --out examples/objects/capability/nextjs.json
import { finalize, emit, slugify, nowIso } from "./_emit.mjs";
import { domainToNamespace } from "../lib/akid.mjs";

const GEN = "openakp/from-github@0.1.0";

function parseArgs(argv) {
  const out = { repo: null, out: null, knowledge: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--knowledge") out.knowledge = true;
    else if (!out.repo) out.repo = a;
  }
  return out;
}

async function gh(path) {
  const headers = { "User-Agent": "openakp-generator", Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// Map a project homepage/host to a reverse-DNS namespace, falling back to GitHub.
function namespaceFor(repo) {
  const host = repo.homepage && /^https?:\/\//.test(repo.homepage)
    ? new URL(repo.homepage).hostname.replace(/^www\./, "")
    : null;
  if (host && host.split(".").length >= 2) return domainToNamespace(host);
  return `com.github.${slugify(repo.owner.login)}`;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.repo || !opts.repo.includes("/")) {
  console.error("usage: from-github.mjs <owner>/<repo> [--out <file>] [--knowledge]");
  process.exit(2);
}

const [owner, name] = opts.repo.split("/");
const repo = await gh(`/repos/${owner}/${name}`);
const ns = namespaceFor(repo);
const slug = slugify(repo.name);
const version = "0.1.0";
const now = nowIso();
const license = repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? repo.license.spdx_id : "proprietary";

const installation = (() => {
  const lang = (repo.language || "").toLowerCase();
  if (lang === "python") return { manager: "pip", package: slug, command: `pip install ${slug}` };
  if (["javascript", "typescript"].includes(lang)) return { manager: "npm", package: slug, command: `npm install ${slug}` };
  if (lang === "rust") return { manager: "cargo", package: slug, command: `cargo add ${slug}` };
  if (lang === "go") return { manager: "go", package: repo.html_url.replace(/^https?:\/\//, ""), command: `go get ${repo.html_url.replace(/^https?:\/\//, "")}` };
  return undefined;
})();

const capability = finalize(
  {
    akp: "0.1",
    id: `akp:${ns}:capability:${slug}@${version}`,
    type: "capability",
    name: repo.name,
    slug,
    version,
    summary: (repo.description || `${repo.name} — a software project on GitHub.`).slice(0, 280),
    publisher: { domain: repo.homepage && /^https?:\/\//.test(repo.homepage) ? new URL(repo.homepage).hostname.replace(/^www\./, "") : "github.com", name: repo.owner.login },
    license,
    created: repo.created_at,
    updated: repo.updated_at,
    tags: [slugify(repo.owner.login), ...(repo.topics ?? []).slice(0, 16).map(slugify), ...(repo.language ? [slugify(repo.language)] : [])].filter((v, i, a) => a.indexOf(v) === i).slice(0, 32),
    provider: {
      name: repo.full_name,
      kind: "library",
      url: repo.homepage && /^https?:\/\//.test(repo.homepage) ? repo.homepage : repo.html_url,
      repository: repo.html_url
    },
    interface: "library",
    ...(installation ? { installation } : {}),
    metrics: { stars: repo.stargazers_count, openIssues: repo.open_issues_count },
    scores: {
      // crude, transparent heuristics — real scores come from the verification network
      confidence: 0.6,
      freshness: 0.7,
      community: Math.min(1, Math.log10((repo.stargazers_count || 0) + 1) / 5),
      reputation: Math.min(1, Math.log10((repo.stargazers_count || 0) + 1) / 5)
    }
  },
  { generator: GEN, sources: [{ title: repo.full_name, url: repo.html_url }], now }
);

emit(capability, opts.out);

if (opts.knowledge && repo.description) {
  const knowledge = finalize(
    {
      akp: "0.1",
      id: `akp:${ns}:knowledge:${slug}-overview@${version}`,
      type: "knowledge",
      kind: "documentation",
      name: `${repo.name} Overview`,
      slug: `${slug}-overview`,
      version,
      summary: (repo.description || "").slice(0, 280),
      publisher: capability.publisher,
      license,
      created: repo.created_at,
      updated: repo.updated_at,
      tags: capability.tags,
      content: { format: "markdown", body: `# ${repo.name}\n\n${repo.description}\n\nRepository: ${repo.html_url}` },
      topics: repo.topics ?? [],
      references: [{ title: "Repository", url: repo.html_url }],
      relationships: [{ type: "references", to: capability.id, weight: 0.9 }]
    },
    { generator: GEN, sources: [{ title: repo.full_name, url: repo.html_url }], now }
  );
  const koutput = opts.out ? opts.out.replace(/\.json$/, "-knowledge.json") : "-";
  emit(knowledge, koutput);
}
