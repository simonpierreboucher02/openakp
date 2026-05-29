// OpenAKP Identifier (AKID) parsing & domain binding.
// Grammar: akp:<namespace>:<type>:<name>[@<version>][#<digest>]
import type { AkidType } from "./types.ts";

const TYPES = new Set<AkidType>([
  "knowledge", "skill", "workflow", "capability",
  "organization", "agent", "dataset", "model", "relationship"
]);

const AKID_RE =
  /^akp:([a-z0-9][a-z0-9.-]*[a-z0-9]):([a-z]+):([a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9])(?:@([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?))?(?:#(sha256-[0-9a-f]{64}))?$/;

export interface ParsedAkid {
  namespace: string;
  type: AkidType;
  name: string;
  version: string | null;
  digest: string | null;
}

export function parseAkid(akid: string): ParsedAkid {
  const m = AKID_RE.exec(akid);
  if (!m) throw new Error(`invalid AKID: ${akid}`);
  const [, namespace, type, name, version, digest] = m;
  if (!TYPES.has(type as AkidType)) throw new Error(`invalid AKID type: ${type}`);
  return { namespace, type: type as AkidType, name, version: version ?? null, digest: digest ?? null };
}

export function isAkid(value: string): boolean {
  try { parseAkid(value); return true; } catch { return false; }
}

export function formatAkid(p: Partial<ParsedAkid> & { namespace: string; type: AkidType; name: string }): string {
  let s = `akp:${p.namespace}:${p.type}:${p.name}`;
  if (p.version) s += `@${p.version}`;
  if (p.digest) s += `#${p.digest}`;
  return s;
}

/** Strip @version and #digest, returning akp:<ns>:<type>:<name>. */
export function baseAkid(akid: string): string {
  const p = parseAkid(akid);
  return `akp:${p.namespace}:${p.type}:${p.name}`;
}

/** Reverse-DNS namespace -> domain. com.docker -> docker.com */
export function namespaceToDomain(ns: string): string {
  return ns.split(".").reverse().join(".");
}

/** Domain -> reverse-DNS namespace. docker.com -> com.docker */
export function domainToNamespace(domain: string): string {
  return domain.split(".").reverse().join(".");
}
