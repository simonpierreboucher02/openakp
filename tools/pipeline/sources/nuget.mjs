// Ingest a real NuGet package → an OpenAKP Capability object + real depends_on
// edges. Source of truth: api.nuget.org flat container (versions) + the .nuspec.
import { fetchJson, fetchText } from "../lib/http.mjs";
import { semver, freshness } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "org.nuget";
const GEN = "openakp/pipeline-nuget@0.1.0";
const FLAT = "https://api.nuget.org/v3-flatcontainer";

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>\\s*([^<]+?)\\s*</${name}>`, "i"));
  return m ? m[1].trim() : null;
}
function attr(tagStr, name) {
  const m = tagStr.match(new RegExp(`${name}\\s*=\\s*"([^"]+)"`, "i"));
  return m ? m[1] : null;
}

export async function ingestNuget(name, { now } = {}) {
  const idl = name.toLowerCase();
  const idx = await fetchJson(`${FLAT}/${encodeURIComponent(idl)}/index.json`);
  if (!idx.ok) return { skipped: [{ source: `nuget:${name}`, reason: idx.error }] };
  const versions = idx.data.versions ?? [];
  if (!versions.length) return { skipped: [{ source: `nuget:${name}`, reason: "no versions" }] };
  const stable = [...versions].reverse().find((v) => !v.includes("-")) || versions[versions.length - 1];
  const version = semver(stable);

  const nuspec = await fetchText(`${FLAT}/${encodeURIComponent(idl)}/${stable}/${encodeURIComponent(idl)}.nuspec`, { retries: 1 });
  let description = null, projectUrl = null, license = "proprietary", deps = [];
  if (nuspec.ok) {
    const xml = nuspec.text;
    description = tag(xml, "description");
    projectUrl = tag(xml, "projectUrl");
    const licExpr = xml.match(/<license[^>]*type="expression"[^>]*>\s*([^<]+?)\s*<\/license>/i);
    license = (licExpr && licExpr[1].trim()) || "proprietary";
    const depTags = xml.match(/<dependency\b[^>]*\/?>/gi) ?? [];
    deps = [...new Set(depTags.map((t) => attr(t, "id")).filter(Boolean))];
  }

  const scores = { confidence: 0.6 };

  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:capability:${slugify(name)}@${version}`,
    type: "capability",
    name,
    slug: slugify(name),
    version,
    summary: (description ?? `${name} — a NuGet package.`).slice(0, 280),
    publisher: { domain: "nuget.org", name: "NuGet" },
    license,
    tags: ["nuget", "dotnet", "csharp"],
    provider: { name, kind: "library", url: projectUrl || undefined },
    interface: "library",
    installation: { manager: "nuget", package: name, command: `dotnet add package ${name}` },
    scores
  }, { generator: GEN, sources: [{ title: name, url: `https://www.nuget.org/packages/${name}` }], now });

  const edges = deps.map((d) => ({
    type: "depends_on",
    from: obj.id,
    to: `akp:${NS}:capability:${slugify(d)}`,
    weight: 0.7,
    evidence: { title: ".nuspec dependencies", url: `https://www.nuget.org/packages/${name}` }
  }));

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "nuget", name: d })) };
}
