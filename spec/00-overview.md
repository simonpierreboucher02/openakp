# 00 — Overview

## The problem

The web was designed for humans. Its primary representation — HTML — interleaves
content, presentation, navigation, and advertising. To use the web, an AI agent
must:

1. **crawl** pages,
2. **parse** HTML into a DOM,
3. **strip** boilerplate and noise,
4. **infer** structure (what is a step? what is a prerequisite?),
5. **infer** intent, freshness, and reliability,
6. and only then **act**.

Every one of these steps is lossy, expensive, and repeated by every agent for
every page. The information an agent actually needs — *what can this do, how do I
do it, is it current, does it work* — is implicit, scattered, and unverifiable.

## The thesis

A website should expose a second, machine-native representation alongside its
human one:

```
Origin
 ├── Human Layer   → HTML / CSS / JS              (rendered for people)
 └── OpenAKP Layer → /.well-known/openakp.json     (structured for agents)
```

OpenAKP is that layer. It standardizes how knowledge, skills, workflows, and
capabilities are **published, identified, discovered, related, scored, and
verified** so that agents consume structured objects instead of scraping pages.

OpenAKP is to agent knowledge what:

- **HTTP** is to document transfer,
- **HTML** is to presentation,
- **DNS** is to name resolution,
- **OpenAPI** is to service description,
- **robots.txt / sitemap.xml** are to crawler coordination.

## The object model

OpenAKP defines four **first-class object types**, all sharing one
[common envelope](./02-objects.md#the-common-envelope):

| Type | One-liner | Analogy |
|------|-----------|---------|
| **Knowledge** | Structured information optimized for agents | A wiki page, but typed |
| **Skill** | *Executable* knowledge: how to perform one task | A runbook with validation |
| **Workflow** | A multi-stage process composed of skills | A pipeline / DAG |
| **Capability** | What a service / API / tool / org can do | An OpenAPI doc, generalized |

Objects are connected by typed [relationships](./04-relationships.md) (`uses`,
`depends_on`, `replaces`, `verified_by`, …) which together form a global
**knowledge graph**. Every object carries dynamic [scores](./05-scoring.md) so
agents can automatically prefer higher-quality knowledge, and may be
continuously re-tested by the [verification network](./06-verification.md).

Every object is named by a globally unique [AKID](./01-identifiers.md):

```
akp:com.docker:skill:run-container@1.0.0
└┬┘ └────┬────┘ └─┬─┘ └─────┬─────┘ └─┬─┘
spec   namespace  type     name     version
       (reverse-DNS, provable by domain ownership)
```

## The layered architecture

OpenAKP is specified as a stack of layers. Each layer depends only on those
below it, so the lower layers can be adopted independently and first.

| Layer | What it provides | Status in v0.1 |
|-------|------------------|----------------|
| **1. Protocol** | Identifiers, objects, discovery — the document formats | **Specified** |
| **2. Registry** | Federated indexing & resolution of objects across origins | Specified (API sketch) |
| **3. Knowledge** | Population of the graph at scale (ingestion/generation) | Tooling provided |
| **4. Execution** | Running skills/workflows and recording replays | Reserved |
| **5. Verification** | Distributed re-testing of objects; result records | Specified (records) |
| **6. Marketplace** | Discovery & distribution of curated packs | Reserved |
| **7. Agent Network** | Agents as contributors of knowledge & verifications | Reserved |
| **8. Knowledge Graph** | The planetary-scale union of all of the above | Emergent |

This repository fully specifies **Layer 1**, defines the data structures for
Layers 2 and 5, and ships reference tooling for Layer 3.

## Design principles

1. **Machine-native, not machine-adapted.** Objects are authored for agents
   first; a human rendering is a projection of the object, not its source.
2. **Decentralized by default.** There is no required central authority. Trust is
   anchored in **domain ownership** (like the web itself), with optional
   federated registries for indexing.
3. **Verifiable over asserted.** A claim that a skill works is cheap; OpenAKP
   makes the *evidence* (verification runs, replays, scores) first-class.
4. **Layered and incrementally adoptable.** Publishing a single
   `/.well-known/openakp.json` with one object is valid and useful on day one.
5. **Versioned and immutable-by-digest.** Every object is semver-versioned and
   content-addressable, so references can be exact and reproducible.
6. **Extensible without forking.** Namespaced `extensions` let publishers add
   fields without breaking conformance.

## Roadmap

- **v0.1 (this draft)** — protocol layer, schemas, discovery, scoring &
  verification record formats, reference tooling (validate / build / generate).
- **v0.2** — object resolution endpoints, signed objects (Ed25519), registry
  federation protocol, catalog pagination format.
- **v0.3** — execution & replay records, verification network protocol.
- **v1.0** — stabilized protocol layer under the OpenAKP Foundation RFC process.

See [Conformance](./08-conformance.md) for the versioning and governance model.
