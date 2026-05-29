"""Composite quality scoring — mirrors spec/05-scoring.md."""
from __future__ import annotations

from datetime import datetime, timezone

QUALITY_WEIGHTS = {
    "verification": 0.30,
    "confidence": 0.25,
    "freshness": 0.20,
    "executionSuccess": 0.15,
    "reputation": 0.07,
    "community": 0.03,
}


def quality_score(scores: dict | None) -> float | None:
    """Weighted mean over the signals actually present; ``None`` if none present."""
    if not scores:
        return None
    num = den = 0.0
    for key, weight in QUALITY_WEIGHTS.items():
        v = scores.get(key)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            num += weight * v
            den += weight
    return (num / den) if den else None


def freshness(updated_iso: str, half_life_days: float = 180.0,
              now: datetime | None = None) -> float:
    """Time-decay: ``0.5 ** (age_days / half_life_days)``."""
    now = now or datetime.now(timezone.utc)
    updated = datetime.fromisoformat(updated_iso.replace("Z", "+00:00"))
    age_days = (now - updated).total_seconds() / 86_400
    if age_days <= 0:
        return 1.0
    return 0.5 ** (age_days / half_life_days)
