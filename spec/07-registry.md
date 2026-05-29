# 07 — Registry

Discovery via `/.well-known/openakp.json` works when you already know the domain.
A **registry** answers the other question: *"across all origins, what knowledge
exists about X?"* — without crawling the entire web. Registries are to OpenAKP
what package registries (npm, crates.io) and search engines are to their
ecosystems.

Registries are an **index and convenience layer, not an authority**. The source
of truth for any object remains its publishing origin (and its digest).
Registries are federated: anyone can run one, and an origin lists the registries
it publishes to in its manifest (`registries`).

## What a registry does

1. **Ingests** objects from origins (by polling manifests/catalogs, by push, or
   by importing generated objects).
2. **Indexes** them for search — full-text, tags, type, publisher, and (where
   embeddings are present) semantic similarity.
3. **Aggregates** the cross-origin [graph](./04-relationships.md), resolving
   edges whose targets live on other origins.
4. **Mirrors** [verification](./06-verification.md) records to compute
   network-wide scores.
5. **Resolves** AKIDs to objects, including across origins.

## Registry API (sketch, v0.1)

The full registry protocol — including federation between registries — is
specified in v0.2. v0.1 fixes the **shape of the core read endpoints** so SDKs
and the CLI can target a stable surface. All responses are JSON.

```
GET  /v0/objects/{akid}
       → the object document for an AKID (404 if unknown).

GET  /v0/search?q=<text>&type=<type>&tag=<tag>&publisher=<domain>&limit=&cursor=
       → { results: ObjectSummary[], cursor?: string }
         ObjectSummary is the catalog summary shape: { id, type, name, summary,
         version, publisher, tags, scores, digest }.

GET  /v0/graph/{akid}?edge=<type>&direction=out|in|both&depth=1
       → { nodes: GraphNode[], edges: Edge[] }

GET  /v0/verification/{akid}
       → { records: VerificationRecord[], aggregate: { verification: number, runs: number } }

POST /v0/objects            (authenticated publishers)
       → ingest/update an object the caller is authorized to publish.
```

Search results are **agent-native**: they return structured objects and scores,
not HTML pages. This is the concrete meaning of "agents consume OpenAKP before
scraping": an agent's first move for a task is a registry `search`, then it
resolves and (if risky) checks verification — all without parsing a web page.

## Federation

Registries form a federation rather than a hierarchy:

- Each registry has an origin identity (its own domain + manifest).
- Registries MAY mirror subsets of one another and MUST preserve each object's
  original `publisher` and `digest` so provenance is never lost.
- An agent MAY consult several registries and merge results, deduplicating by
  AKID and preferring records with verifiable digests.

The reference registry implementation, federation protocol, and anti-spam /
namespace-ownership enforcement are tracked for v0.2. `registry.openakp.org` is
the intended reference deployment.

## Local index

The [`build-catalog.mjs`](../tools/build-catalog.mjs) tool produces the
building blocks a registry ingests — `catalog.json` (searchable summaries) and
`graph.json` (nodes + edges) — from a directory of objects. A minimal "registry"
is just these two files served statically; a full registry adds search,
federation, and verification aggregation on top.
