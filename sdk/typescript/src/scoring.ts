// Composite quality scoring — mirrors spec/05-scoring.md and tools/lib/workspace.mjs.
import type { Scores } from "./types.ts";

export const QUALITY_WEIGHTS: Record<keyof Scores, number> = {
  verification: 0.3,
  confidence: 0.25,
  freshness: 0.2,
  executionSuccess: 0.15,
  reputation: 0.07,
  community: 0.03
};

/** Weighted mean over the signals actually present; null if none present. */
export function qualityScore(scores: Scores | undefined): number | null {
  if (!scores) return null;
  let num = 0, den = 0;
  for (const k of Object.keys(QUALITY_WEIGHTS) as Array<keyof Scores>) {
    const v = scores[k];
    if (typeof v === "number") { num += QUALITY_WEIGHTS[k] * v; den += QUALITY_WEIGHTS[k]; }
  }
  return den ? num / den : null;
}

/** Time-decay freshness: 0.5 ^ (ageDays / halfLifeDays). */
export function freshness(updatedISO: string, halfLifeDays = 180, now = new Date()): number {
  const ageDays = (now.getTime() - new Date(updatedISO).getTime()) / 86_400_000;
  if (ageDays <= 0) return 1;
  return Math.pow(0.5, ageDays / halfLifeDays);
}
