# Knowledge Population & Ingestion Strategy

> The single biggest risk to OpenAKP is **cold start**: a perfect protocol with
> an empty registry has no value. OpenAKP must launch already full of useful,
> validated, interconnected knowledge.

This document is the bridge between the *protocol* (which this repo specifies in
full) and the *content* (which must be generated at scale). It defines how the
generation pipeline grows from a handful of hand-authored examples to millions of
objects.

## Targets (pre-adoption)

| Object | Day-1 target | Note |
|--------|-------------|------|
| Knowledge | 1M+ | docs, guides, references, papers |
| Skills | 100K+ | executable, validatable procedures |
| Workflows | 50K+ | multi-stage processes |
| Capabilities (tools/APIs) | 110K+ | from GitHub + OpenAPI corpora |
| Relationships | 10M+ | dependency/uses/replaces edges |

These are **direction**, not a claim. Every generated object passes
`tools/validate.mjs`; nothing enters the index unvalidated. Where coverage is
bounded (top-N repos, sampled APIs), that bound is recorded, never hidden.

## The pipeline today

> **Implemented.** The [ingestion pipeline](../tools/pipeline) (`npm run pipeline`)
> orchestrates the generators below over real registries (npm, PyPI, GitHub),
> follows real dependencies by BFS, validates every object, dedupes, and writes a
> registry-ready `content/` workspace. A default run ingests ~200 real
> capabilities and ~400 real `depends_on` edges. See
> [tools/pipeline/README.md](../tools/pipeline/README.md).

The single-source [generators](../tools/generate) produce schema-valid objects
from real sources and are the building blocks the pipeline orchestrates:

| Generator | Input | Produces |
|-----------|-------|----------|
| [`from-github`](../tools/generate/from-github.mjs) | `owner/repo` | a Capability (+ optional Knowledge) with metrics & install info |
| [`from-openapi`](../tools/generate/from-openapi.mjs) | OpenAPI 3.x JSON | a Capability with one operation per path/method |
| [`from-readme`](../tools/generate/from-readme.mjs) | Markdown file | a Knowledge object with inline content |

Every generator: derives a reverse-DNS namespace, stamps `provenance`
(`method: generated`, `generator`, `sources`), computes a `digest`, and
**validates before writing**. This is the unit that scales.

## Scaling to the corpus (the phases)

The founding vision enumerates fifteen content phases; mapped onto the pipeline:

| Phase | Source corpus | Generator path |
|-------|---------------|----------------|
| 1–2 Languages & frameworks | official docs sites | `from-readme` / docs crawler → Knowledge + Skills |
| 3–4 Infra & databases | docs + CLIs + OpenAPI | `from-openapi` + `from-readme` → Capabilities |
| 5 AI | model cards, MCP servers | `from-readme` + Capability(`interface: mcp`) |
| 6 Open source (top 100K repos) | GitHub API | `from-github` at scale |
| 7 APIs | OpenAPI/Swagger directories | `from-openapi` batch |
| 8 Operating systems | man pages, admin guides | `from-readme` → Skills |
| 9–11 Science/finance/research | OpenAlex, arXiv, SSRN, CrossRef | metadata importers → Knowledge(`kind: paper`) |
| 12 Human skills | curated playbooks | authored + `from-readme` |
| 13 Workflows (100K+) | composed from skills | workflow synthesizer over the skill graph |
| 14 Agent packs | tool docs | curated Capability + Skill packs |
| 15 Relationships | all of the above | edge inference (see below) |

New generators slot in behind the same dispatcher
(`tools/generate/index.mjs <source>`) and the same `_emit` contract
(finalize → validate → emit), so the corpus grows without changing the protocol.

## Relationship inference

Edges (Phase 15) are mined, not hand-written, from signals already present:

- **`depends_on` / `built_with`** — from manifest files (`package.json`,
  `requirements.txt`, `go.mod`, `Cargo.toml`) of ingested repos.
- **`uses`** — from a skill's `environment.tools` and `dependencies`.
- **`references`** — from links/citations in knowledge content.
- **`replaces` / `competes_with`** — from "alternatives to X" curation and
  deprecation notices.

Targets may be **unresolved** at insert time and resolved later as more origins
publish — see [Relationships](../spec/04-relationships.md). This is what makes
asserting 10M edges before full adoption tractable.

## Quality gates

1. **Schema validity** — `tools/validate.mjs` (hard gate).
2. **Provenance** — every generated object carries `generator` + `sources`.
3. **Dedup** — by AKID and by content `digest`.
4. **Verification** — executable objects (skills/workflows) are queued to the
   [verification network](../spec/06-verification.md); unverified objects rank
   lower (absent `verification` score), they are not blocked.
5. **Freshness** — re-ingest on a cadence per source; `updated` drives the
   freshness score.

## Long-term: continuous ingestion

The end state is a set of always-on ingesters that turn the open web into
validated AKP objects: public GitHub repos, official docs, RFCs,
arXiv/SSRN/OpenAlex, public APIs, OS manuals, Q&A corpora, and open courseware —
each becoming linked, scored, verifiable objects an agent can consume directly.
That continuous ingestion, more than any single object, is where OpenAKP's value
compounds.
