# OpenAKP — The Open Agent Knowledge Protocol

> The knowledge layer for the Agentic Internet.

[![CI](https://github.com/simonpierreboucher02/openakp/actions/workflows/ci.yml/badge.svg)](https://github.com/simonpierreboucher02/openakp/actions/workflows/ci.yml)
[![spec](https://img.shields.io/badge/spec-v0.1-6e8efb?style=flat-square)](./spec)
[![license](https://img.shields.io/badge/license-Apache--2.0%20%2B%20CC--BY--4.0-3b82f6?style=flat-square)](./LICENSE)
![objects](https://img.shields.io/badge/objects-31k-4fe0c0?style=flat-square)
![capabilities](https://img.shields.io/badge/capabilities-24k-4fe0c0?style=flat-square)
![skills](https://img.shields.io/badge/skills-7k-4fe0c0?style=flat-square)
![knowledge](https://img.shields.io/badge/knowledge-285-4fe0c0?style=flat-square)
![relationships](https://img.shields.io/badge/relationships-131k-b48cff?style=flat-square)
![sources](https://img.shields.io/badge/ingest%20sources-30%20(21%20live)-b48cff?style=flat-square)
![tests](https://img.shields.io/badge/tests-49%20passing-22c55e?style=flat-square)
[![Node](https://img.shields.io/badge/Node-%E2%89%A522-339933?style=flat-square&logo=node.js&logoColor=white)](./package.json)
[![Python](https://img.shields.io/badge/Python-%E2%89%A53.10-3776AB?style=flat-square&logo=python&logoColor=white)](./sdk/python)
[![TypeScript](https://img.shields.io/badge/TypeScript-SDK-3178C6?style=flat-square&logo=typescript&logoColor=white)](./sdk/typescript)
[![author](https://img.shields.io/badge/author-Simon--Pierre%20Boucher-6e8efb?style=flat-square)](https://github.com/simonpierreboucher02)

<sub>Metrics reflect the reference corpus assembled by the ingestion pipeline (`npm run registry:full`); they grow as more sources are ingested.</sub>

The web was built for humans. AI agents are forced to crawl pages, strip noise,
infer structure, infer freshness, and guess at reliability. **OpenAKP** is a
machine-native knowledge layer that lets any website, organization, API, lab, or
developer publish structured, verifiable, executable knowledge that agents can
consume directly — no scraping required.

```
Website
 ├── Human Layer   →  HTML / CSS / JS        (for people)
 └── OpenAKP Layer →  /.well-known/openakp.json  (for agents)
```

OpenAKP is to **knowledge, skills, and workflows** what HTTP is to documents,
OpenAPI is to services, and DNS is to discovery.

---

## What's in this repository

This repo is the **normative foundation** of OpenAKP — the standard itself plus
the reference tooling to author, validate, and generate conformant objects.

| Path | What it is |
|------|------------|
| [`spec/`](./spec) | The OpenAKP v0.1 specification (normative) |
| [`schemas/`](./schemas) | Canonical JSON Schemas (draft 2020-12) for every object type |
| [`examples/`](./examples) | Real, validated example objects + a discovery manifest |
| [`tools/`](./tools) | Validation harness, generators, and the [ingestion pipeline](./tools/pipeline) |
| [`bin/openakp.mjs`](./bin/openakp.mjs) | The `openakp` CLI (search / show / graph / verify / …) |
| [`sdk/typescript`](./sdk/typescript) · [`sdk/python`](./sdk/python) | Official SDKs (discovery, resolution, AKIDs, digests, search) |
| [`registry/`](./registry) | Reference registry service (the v0.1 read API the SDKs target) |
| [`web/`](./web) | The homepage — premium, zero-build, with live registry search |
| [`docs/`](./docs) | The knowledge population & ingestion strategy |

## The object model in one screen

OpenAKP defines four first-class object types, all sharing a common envelope:

- **Knowledge** — structured information optimized for agents (docs, guides, references).
- **Skill** — *executable* knowledge: how to perform a task, with steps, validation, failure modes.
- **Workflow** — a multi-stage process composed of skills, executable end-to-end.
- **Capability** — what a service / API / tool / org can *do*, machine-discoverable.

Objects are connected by typed **relationships** (`uses`, `depends_on`,
`replaces`, `verified_by`, …) forming a global knowledge graph. Every object
carries dynamic **scores** (confidence, freshness, verification, community,
reputation) so agents can automatically prefer the best knowledge.

Every object has a globally unique **AKID**:

```
akp:com.docker:skill:run-container@1.0.0
    └─ namespace ┘ └type┘ └── name ──┘└version┘
```

The namespace is reverse-DNS and is **provable** by domain ownership via
`/.well-known/openakp.json`.

## Quick start

```bash
npm install              # installs the validator (ajv)
npm run validate         # validate every example object + manifest against the schemas
npm run build            # build the catalog index, graph edges, and manifest stats
npm run generate -- --help   # the generation pipeline
```

## The `openakp` CLI

```bash
npm link                 # or: npm install -g .   → puts `openakp` on your PATH
openakp help             # (or run any command via: node bin/openakp.mjs <cmd>)
```

```bash
# Discover
openakp search docker --type skill          # ranked by composite quality score
openakp show   akp:com.docker:skill:run-container
openakp graph  akp:com.docker:skill:run-container --depth 2 --direction both
openakp stats                               # summarize the workspace

# Author & verify
openakp validate examples/                  # schema conformance (the oracle)
openakp verify  akp:com.docker:skill:run-container   # schema + binding + digest + records
openakp generate github vercel/next.js --knowledge
openakp build --check                        # detect catalog/manifest drift
openakp manifest --write                     # recompute discovery-manifest counts
```

The CLI operates on a *workspace* (a directory of objects) — `./examples` by
default, or any directory via `--root <dir>`.

## SDKs

Official clients for discovery, AKID resolution, canonical digests, scoring, and
registry search. Their digest algorithms are **byte-compatible** with each other
and the reference tooling (proven by cross-language tests).

```ts
// TypeScript — sdk/typescript  (Node ≥ 22)
import { OpenAKPClient } from "@openakp/sdk";
const client = new OpenAKPClient({ registry: "https://registry.openakp.org" });
const skill = await client.resolveObject("akp:com.docker:skill:run-container@1.0.0");
```

```python
# Python — sdk/python  (≥ 3.10, zero dependencies)
from openakp import OpenAKPClient
client = OpenAKPClient(registry="https://registry.openakp.org")
skill = client.resolve_object("akp:com.docker:skill:run-container@1.0.0")
```

## Populate it with real content

The [ingestion pipeline](./tools/pipeline) turns **real public sources** into
validated objects, **real `depends_on` relationships** (followed by BFS), and
real **skills**:

- **npm · PyPI · Crates.io · Go · RubyGems · Maven · Homebrew · Packagist · NuGet** → Capability objects + real dependency edges
- **GitHub** → Capability objects + real metrics
- **tldr-pages · cheat.sh** → **Skill** objects (each example command becomes a step)

Nothing is fabricated — every object is fetched live and schema-validated before
it's written; the run reports exactly what was ingested, dropped, and skipped.

```bash
npm run pipeline                          # ingest seed sources + their real deps → ./content
npm run pipeline -- --max 1200 --depth 3  # go wider/deeper
npm run registry:content                  # serve the real corpus on :8787
npm run web                               # the homepage shows the real counts + live skills
```

A `--max 1200 --depth 3` run ingests ~1,000 real objects (capabilities + skills)
and ~2,000 real dependency edges across twelve sources, in well under a minute.

## Registry

The reference [registry service](./registry) implements the v0.1 read API the
SDKs target — search, resolve, graph, verification, and authenticated ingest:

```bash
npm run registry                          # serves ./examples on :8787
curl 'localhost:8787/v0/search?q=docker'  # ranked, structured results — not web pages
```

## Homepage

A premium, zero-build [homepage](./web) with an animated knowledge-graph hero and
a search box that queries the live registry:

```bash
npm run web        # http://localhost:5173
npm run registry   # (optional) → the homepage search returns live results
```

Run everything — schemas, catalog, both SDKs, and the registry integration tests:

```bash
npm run test:all
```

### Generate AKP objects from real sources

```bash
# A capability + knowledge object from a public GitHub repo
node tools/generate/from-github.mjs vercel/next.js

# A capability object (with operations) from an OpenAPI document
node tools/generate/from-openapi.mjs ./path/to/openapi.json

# A knowledge object from a markdown document
node tools/generate/from-readme.mjs ./README.md --namespace org.openakp
```

## Status

`v0.1` — **draft**. This is the founding specification. The protocol grammar,
schemas, and discovery mechanism are intended to be stable enough to build on,
but breaking changes are expected before `v1.0`. See
[`spec/08-conformance.md`](./spec/08-conformance.md) and the
[roadmap](./spec/00-overview.md#roadmap).

## Author

Designed and built by **Simon-Pierre Boucher** — [@simonpierreboucher02](https://github.com/simonpierreboucher02).

Contributions, RFCs, and new ingestion sources are welcome.

## License

Specification: **CC BY 4.0**. Reference code under `tools/`: **Apache-2.0**.
See [`LICENSE`](./LICENSE).
