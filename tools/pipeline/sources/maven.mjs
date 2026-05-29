// Ingest a real Maven Central artifact → an OpenAKP Capability object + real
// depends_on edges. Source of truth: search.maven.org (latest version) and the
// real POM at repo1.maven.org (dependencies). Input coordinate: "group:artifact".
import { fetchJson, fetchText } from "../lib/http.mjs";
import { semver, freshness } from "../lib/util.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const GEN = "openakp/pipeline-maven@0.1.0";

// A Maven groupId is already reverse-DNS (com.google.guava). Use it directly as
// the namespace when it has a dot; otherwise scope it under the registry.
function groupToNamespace(group) {
  if (group.includes(".")) return group.split(".").map(slugify).join(".");
  return `org.maven.${slugify(group)}`;
}
function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}>\\s*([^<]+?)\\s*</${name}>`, "i"));
  return m ? m[1].trim() : null;
}

export async function ingestMaven(coord, { now } = {}) {
  const [group, artifact] = coord.split(":");
  if (!group || !artifact) return { skipped: [{ source: `maven:${coord}`, reason: "expected group:artifact" }] };

  const q = encodeURIComponent(`g:"${group}" AND a:"${artifact}"`);
  const search = await fetchJson(`https://search.maven.org/solrsearch/select?q=${q}&rows=1&wt=json`);
  if (!search.ok) return { skipped: [{ source: `maven:${coord}`, reason: search.error }] };
  const doc = search.data?.response?.docs?.[0];
  if (!doc) return { skipped: [{ source: `maven:${coord}`, reason: "not found on Maven Central" }] };
  const rawVersion = doc.latestVersion || doc.v;
  const version = semver(rawVersion);
  const ns = groupToNamespace(group);
  const slug = slugify(artifact);

  // Fetch the POM for real dependencies + license.
  let deps = [], license = "proprietary";
  if (rawVersion) {
    const pomUrl = `https://repo1.maven.org/maven2/${group.replace(/\./g, "/")}/${artifact}/${rawVersion}/${artifact}-${rawVersion}.pom`;
    const pom = await fetchText(pomUrl, { retries: 1 });
    if (pom.ok) {
      const xml = pom.text.replace(/<dependencyManagement>[\s\S]*?<\/dependencyManagement>/gi, "");
      license = tag(xml, "name") && /<licenses>/i.test(xml) ? (xml.match(/<license>[\s\S]*?<name>\s*([^<]+?)\s*<\/name>/i)?.[1]?.trim() || "proprietary") : "proprietary";
      const blocks = xml.match(/<dependency>[\s\S]*?<\/dependency>/gi) ?? [];
      for (const b of blocks) {
        const scope = (tag(b, "scope") || "compile").toLowerCase();
        if (["test", "provided", "system"].includes(scope)) continue;
        if ((tag(b, "optional") || "").toLowerCase() === "true") continue;
        let gid = tag(b, "groupId");
        const aid = tag(b, "artifactId");
        if (!gid || !aid) continue;
        if (/\$\{project\.groupId\}|\$\{pom\.groupId\}/.test(gid)) gid = group;
        if (gid.includes("$")) continue; // unresolved property
        deps.push(`${gid}:${aid}`);
      }
    }
  }
  deps = [...new Set(deps)];

  const scores = { confidence: 0.6 };
  const fr = doc.timestamp ? freshness(new Date(doc.timestamp).toISOString()) : null;
  if (fr != null) scores.freshness = fr;

  const obj = finalize({
    akp: "0.1",
    id: `akp:${ns}:capability:${slug}@${version}`,
    type: "capability",
    name: `${group}:${artifact}`,
    slug,
    version,
    summary: `${artifact} — a Maven Central artifact (${group}).`.slice(0, 280),
    publisher: { domain: "maven.org", name: "Maven Central" },
    license,
    tags: ["maven", "java"],
    provider: { name: `${group}:${artifact}`, kind: "library", url: `https://central.sonatype.com/artifact/${group}/${artifact}` },
    interface: "library",
    installation: { manager: "maven", package: `${group}:${artifact}`, command: `<dependency><groupId>${group}</groupId><artifactId>${artifact}</artifactId></dependency>` },
    scores
  }, { generator: GEN, sources: [{ title: `${group}:${artifact}`, url: `https://central.sonatype.com/artifact/${group}/${artifact}` }], now });

  const edges = deps.map((d) => {
    const [dg, da] = d.split(":");
    return {
      type: "depends_on",
      from: obj.id,
      to: `akp:${groupToNamespace(dg)}:capability:${slugify(da)}`,
      weight: 0.7,
      evidence: { title: "pom.xml dependencies", url: `https://central.sonatype.com/artifact/${group}/${artifact}` }
    };
  });

  return { objects: [obj], edges, deps: deps.map((d) => ({ registry: "maven", name: d })) };
}
