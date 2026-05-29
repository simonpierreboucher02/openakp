// Ingest a real PyPI package → an OpenAKP Capability object + real depends_on edges.
// Source of truth: pypi.org/pypi/<name>/json.
import { fetchJson } from "../lib/http.mjs";
import { semver, logScore } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "org.pypi";
const GEN = "openakp/pipeline-pypi@0.1.0";

// "requests (>=2.0); extra == 'socks'" → { name: "requests", optional: true }
// A dependency gated behind an `extra ==` marker is an optional extra; skip it.
function parseRequire(req) {
  const m = req.match(/^([A-Za-z0-9_.-]+)/);
  if (!m) return null;
  return { name: m[1], optional: /;\s*extra\s*==/.test(req) };
}

export async function ingestPypi(name, { now, knowledge } = {}) {
  const meta = await fetchJson(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`);
  if (!meta.ok) return { skipped: [{ source: `pypi:${name}`, reason: meta.error }] };
  const info = meta.data.info ?? {};
  const version = semver(info.version);
  const slug = slugify(info.name || name);

  const home = info.home_page || info.project_urls?.Homepage || info.project_urls?.Source;
  const license = (info.license && info.license.length < 40 ? info.license : info.classifiers?.find((c) => c.startsWith("License ::"))?.split("::").pop()?.trim()) || "proprietary";

  const reqs = (info.requires_dist ?? []).map(parseRequire).filter(Boolean).filter((r) => !r.optional);
  const depNames = [...new Set(reqs.map((r) => r.name))];

  const keywords = (info.keywords || "").split(/[,\s]+/).filter(Boolean).map(slugify);

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slug}@${version}`,
    type: "capability",
    name: info.name || name,
    slug,
    version,
    summary: (info.summary ?? `${name} — a Python package.`).slice(0, 280),
    publisher: { domain: "pypi.org", name: "PyPI" },
    license,
    tags: [...new Set(["pypi", "python", ...keywords].filter(Boolean))].slice(0, 32),
    provider: { name: info.name || name, kind: "library", url: home, repository: info.project_urls?.Source },
    interface: "library",
    installation: { manager: "pip", package: name, command: `pip install ${name}` },
    scores: { confidence: 0.6 }
  }, { generator: GEN, sources: [{ title: name, url: `https://pypi.org/project/${name}/` }], now });

  const edges = depNames.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: "requires_dist", url: `https://pypi.org/project/${name}/` }
  }));

  const objects = [obj];
  // Real documentation: PyPI's long description is the project README.
  if (knowledge && info.description && info.description.length > 200) {
    const md = (info.description_content_type || "").includes("markdown");
    objects.push(finalize({
      akp: "0.1",
      id: `akp:${NS}:knowledge:${slug}-readme@${version}`,
      type: "knowledge",
      kind: "documentation",
      name: `${info.name || name} — documentation`,
      slug: `${slug}-readme`,
      version,
      summary: (info.summary || `Documentation for the ${name} Python package.`).slice(0, 280),
      publisher: { domain: "pypi.org", name: "PyPI" },
      license,
      tags: ["python", "documentation", "pypi"],
      content: { format: md ? "markdown" : "text", body: info.description.slice(0, 40000), wordCount: (info.description.match(/\S+/g) || []).length },
      audience: ["intermediate", "agent"],
      relationships: [{ type: "references", to: obj.id, weight: 0.9 }]
    }, { generator: GEN, sources: [{ title: name, url: `https://pypi.org/project/${name}/` }], now }));
  }

  return { objects, edges, deps: depNames.map((d) => ({ registry: "pypi", name: d })) };
}
