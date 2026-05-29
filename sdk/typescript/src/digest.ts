// Canonical content digest — identical algorithm to tools/lib/akid.mjs so
// digests computed by the SDK match those produced by the reference tooling.
import { createHash } from "node:crypto";

/** Deterministic JSON: keys sorted, the `digest` field excluded, no whitespace. */
export function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => k !== "digest").sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(obj[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function digestObject(obj: unknown): string {
  return "sha256-" + createHash("sha256").update(canonicalize(obj)).digest("hex");
}

/** True iff the object's `digest` field matches its recomputed canonical digest. */
export function verifyDigest(obj: { digest?: string }): boolean {
  if (!obj.digest) return false;
  return digestObject(obj) === obj.digest;
}
