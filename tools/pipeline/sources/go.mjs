// Ingest a real Go module → an OpenAKP Capability object + real depends_on edges.
// Source of truth: the official Go module proxy (proxy.golang.org):
//   <module>/@latest        → { Version, Time }
//   <module>/@v/<ver>.mod    → the real go.mod (parsed for `require` directives)
import { fetchJson, fetchText } from "../lib/http.mjs";
import { semver, freshness } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const GEN = "openakp/pipeline-go@0.1.0";

// github.com/gin-gonic/gin → { namespace: "com.github.gin-gonic", name: "gin" }
// golang.org/x/text        → { namespace: "org.golang.x",        name: "text" }
export function moduleToAkid(modPath) {
  const clean = modPath.replace(/\/v\d+$/, ""); // drop /v2, /v3 major suffix
  const parts = clean.split("/");
  const host = parts[0];
  const hostNs = host.split(".").reverse().map(slugify).join(".");
  const mid = parts.slice(1, -1).map(slugify).filter(Boolean);
  const name = slugify(parts[parts.length - 1] || host);
  const namespace = [hostNs, ...mid].join(".");
  return { namespace, name };
}

function parseRequires(goMod) {
  const out = [];
  let inBlock = false;
  for (const raw of goMod.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("//")) continue;
    if (inBlock) {
      if (line === ")") { inBlock = false; continue; }
      if (line.includes("// indirect")) continue; // direct deps only
      const m = line.match(/^([^\s]+)\s+(v[^\s]+)/);
      if (m) out.push(m[1].replace(/"/g, ""));
      continue;
    }
    if (/^require\s*\($/.test(line)) { inBlock = true; continue; }
    const single = line.match(/^require\s+([^\s]+)\s+(v[^\s]+)/);
    if (single && !single[1].includes("//")) out.push(single[1].replace(/"/g, ""));
  }
  return [...new Set(out)];
}

export async function ingestGo(modPath, { now } = {}) {
  const enc = modPath; // curated modules are already lowercase-safe
  const latest = await fetchJson(`https://proxy.golang.org/${enc}/@latest`);
  if (!latest.ok) return { skipped: [{ source: `go:${modPath}`, reason: latest.error }] };
  const ver = latest.data.Version;
  const version = semver(String(ver).replace(/^v/, ""));

  let deps = [];
  if (ver) {
    const mod = await fetchText(`https://proxy.golang.org/${enc}/@v/${ver}.mod`, { retries: 1 });
    if (mod.ok) deps = parseRequires(mod.text);
  }

  const { namespace, name } = moduleToAkid(modPath);
  const scores = { confidence: 0.6 };
  const fr = freshness(latest.data.Time);
  if (fr != null) scores.freshness = fr;

  const repoUrl = modPath.startsWith("github.com/") ? `https://${modPath.replace(/\/v\d+$/, "")}` : undefined;

  const obj = finalize({
    akp: "0.1",
    id: `akp:${namespace}:capability:${name}@${version}`,
    type: "capability",
    name: modPath,
    slug: name,
    version,
    summary: `${modPath} — a Go module.`,
    publisher: { domain: modPath.split("/")[0], name: modPath.split("/")[0] },
    license: "proprietary",
    tags: ["go", "golang"],
    provider: { name: modPath, kind: "library", url: `https://pkg.go.dev/${modPath}`, repository: repoUrl },
    interface: "library",
    installation: { manager: "go", package: modPath, command: `go get ${modPath}` },
    scores
  }, { generator: GEN, sources: [{ title: modPath, url: `https://pkg.go.dev/${modPath}` }], now });

  const edges = deps.map((d) => {
    const t = moduleToAkid(d);
    return {
      type: "depends_on",
      from: obj.id,
      to: `akp:${t.namespace}:capability:${t.name}`,
      weight: 0.7,
      evidence: { title: "go.mod require", url: `https://pkg.go.dev/${modPath}` }
    };
  });

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "go", name: d })) };
}
