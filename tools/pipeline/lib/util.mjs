// Small shared helpers for ingesters.

// Coerce any version string to a schema-valid semver (X.Y.Z[-pre]); fallback 0.0.0.
export function semver(v) {
  if (typeof v !== "string") return "0.0.0";
  const m = v.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?/);
  if (m) return `${m[1]}.${m[2]}.${m[3]}`;
  const m2 = v.match(/^(\d+)\.(\d+)$/);
  if (m2) return `${m2[1]}.${m2[2]}.0`;
  const m1 = v.match(/^(\d+)$/);
  if (m1) return `${m1[1]}.0.0`;
  return "0.0.0";
}

// Time-decay freshness in [0,1] from an ISO timestamp; null if unknown.
export function freshness(iso, halfLifeDays = 180) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const ageDays = (Date.now() - t) / 86_400_000;
  if (ageDays <= 0) return 1;
  return Number((0.5 ** (ageDays / halfLifeDays)).toFixed(4));
}

// Bounded log scaling for count-like signals → [0,1].
export function logScore(count, ceilingLog10 = 6) {
  if (!count || count < 0) return 0;
  return Number(Math.min(1, Math.log10(1 + count) / ceilingLog10).toFixed(4));
}

// host → reverse-DNS namespace (www stripped). null if not a usable host.
export function hostToNamespace(host) {
  if (!host) return null;
  const h = host.replace(/^www\./, "");
  if (!h.includes(".")) return null;
  return h.split(".").reverse().join(".");
}

export function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}
