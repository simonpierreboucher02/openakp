# 05 — Scoring

Knowledge that merely *exists* is not enough; agents need to know which knowledge
to *trust*. Every object carries a `scores` object — dynamic quality signals in
the closed interval `[0, 1]` — so agents can rank and select automatically.

Schema: [`common.schema.json#/$defs/scores`](../schemas/common.schema.json).

## The signals

| Signal | Question it answers | Primary source |
|--------|---------------------|----------------|
| `confidence` | Is this correct and complete? | Author assertion, refined by usage |
| `freshness` | Is this current? | `updated` vs. a decay half-life |
| `verification` | Does it actually work, lately? | [Verification network](./06-verification.md) |
| `community` | Do humans rate/adopt it? | Ratings, stars, downloads |
| `reputation` | Is the publisher/author trustworthy? | Publisher track record |
| `executionSuccess` | Do real executions succeed? | Execution/replay records |

All are optional; an absent score means "unknown", which an agent SHOULD treat as
more uncertain than a low-but-present score, **not** as zero.

## Computation guidance (non-normative)

Scoring algorithms are deliberately **not** mandated in v0.1 — different
consumers will weight signals differently. The following are recommended
reference computations so independent implementations converge.

### Freshness

A time-decay against a per-`kind` half-life `H`:

```
freshness = 0.5 ^ (age / H),  age = now − updated
```

Suggested half-lives: fast-moving docs/skills `H = 180d`; standards/specs
`H = 730d`; concepts/math `H = 1825d`. An object past `validUntil` SHOULD have
`freshness = 0`.

### Verification

A recency- and volume-weighted success rate from verification runs (see
[Verification](./06-verification.md)):

```
verification = (Σ wᵢ · passᵢ) / (Σ wᵢ),   wᵢ = recencyWeight(runᵢ) · log10(1 + nᵢ)
```

where `passᵢ ∈ {0,1}`, `nᵢ` is the run's sample size, and `recencyWeight` decays
older runs. With zero runs, `verification` is **absent**, not `0`.

### Community & reputation

Bounded log-scaling of count-like signals keeps any single huge number from
saturating the score, e.g. `min(1, log10(1 + stars) / 5)` (used by the
[GitHub generator](../tools/generate/from-github.mjs)). Reputation SHOULD
incorporate the publisher's verified history across all their objects.

### A composite for ranking

When an agent needs one number to rank candidates, a transparent weighted mean
over **present** signals is recommended (re-normalizing weights over the signals
that are present):

```
quality = Σ wₛ · scoreₛ  /  Σ wₛ          (s ranges over present signals)

default weights:
  verification 0.30   confidence 0.25   freshness 0.20
  executionSuccess 0.15   reputation 0.07   community 0.03
```

Agents performing a **risky** action SHOULD weight `verification` and
`executionSuccess` higher and SHOULD refuse to act below a configurable floor.

## Trust boundary

Scores asserted by a publisher about its *own* objects (`confidence`,
`reputation`) are self-reported and MUST be treated with appropriate skepticism.
Scores derived from independent evidence (`verification`, `executionSuccess`,
third-party `community`) are stronger. The verification network exists precisely
to provide signals an agent does not have to take on faith — see the next
chapter.
