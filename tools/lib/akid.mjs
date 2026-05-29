// OpenAKP Identifier (AKID) helpers + canonical content digest.
// Grammar: akp:<namespace>:<type>:<name>[@<version>][#<digest>]
import { createHash } from "node:crypto";

const TYPES = new Set([
  "knowledge", "skill", "workflow", "capability",
  "organization", "agent", "dataset", "model", "relationship"
]);

const AKID_RE =
  /^akp:([a-z0-9][a-z0-9.-]*[a-z0-9]):([a-z]+):([a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9])(?:@([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?))?(?:#(sha256-[0-9a-f]{64}))?$/;

export function parseAkid(akid) {
  const m = AKID_RE.exec(akid);
  if (!m) throw new Error(`invalid AKID: ${akid}`);
  const [, namespace, type, name, version, digest] = m;
  if (!TYPES.has(type)) throw new Error(`invalid AKID type: ${type}`);
  return { namespace, type, name, version: version ?? null, digest: digest ?? null };
}

export function formatAkid({ namespace, type, name, version, digest }) {
  let s = `akp:${namespace}:${type}:${name}`;
  if (version) s += `@${version}`;
  if (digest) s += `#${digest}`;
  return s;
}

// Reverse-DNS namespace <-> domain. com.docker <-> docker.com
export function namespaceToDomain(ns) {
  return ns.split(".").reverse().join(".");
}
export function domainToNamespace(domain) {
  return domain.split(".").reverse().join(".");
}

// Deterministic JSON canonicalization (sorted keys) for stable digests.
export function canonicalize(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  if (value && typeof value === "object") {
    const keys = Object.keys(value).filter((k) => k !== "digest").sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function digestObject(obj) {
  const h = createHash("sha256").update(canonicalize(obj)).digest("hex");
  return `sha256-${h}`;
}
