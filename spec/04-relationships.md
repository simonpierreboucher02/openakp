# 04 — Relationships

OpenAKP objects are nodes in a directed, typed, weighted **knowledge graph**.
Edges are called **relationships**. The graph is what lets an agent ask "what
does this skill depend on?", "what replaces this deprecated tool?", or "what has
verified this workflow?".

## The edge model

A relationship is defined in
[`common.schema.json#/$defs/relationship`](../schemas/common.schema.json):

```json
{ "type": "uses", "from": "<akid>", "to": "<akid>", "weight": 0.9, "evidence": { "url": "..." } }
```

| Field | Req | Meaning |
|-------|-----|---------|
| `type` | ✔ | The edge type (see below). |
| `to` | ✔ | Target AKID. |
| `from` | | Source AKID. When the edge is **inlined** on an object's `relationships`, `from` defaults to that object's `id`. |
| `weight` | | Strength/importance in `[0,1]`. |
| `evidence` | | A `reference` ( `{ title?, url?, akid? }` ) supporting the edge. |

Edges may be **inlined** on the source object (most common) or stored
**standalone** as JSON arrays (useful for bulk import and for third parties
asserting edges they don't own — e.g. a verifier publishing `validated_by`).
The reference [build tool](../tools/build-catalog.mjs) merges both into a single
`graph.json`.

## Edge types

The normative enum is in `common.schema.json#/$defs/relationshipType`.

| Type | Direction (`from → to`) reads as |
|------|----------------------------------|
| `uses` | source uses target at runtime |
| `depends_on` | source requires target to exist/function |
| `requires` | source requires target as a hard precondition |
| `replaces` | source supersedes target |
| `competes_with` | source is an alternative to target (symmetric in meaning) |
| `improves` | source is an enhancement of target |
| `extends` | source builds on / specializes target |
| `references` | source cites target |
| `built_with` | source was built using target |
| `inspired_by` | source was influenced by target |
| `validated_by` | source has been verified by target (a verifier/result) |
| `generated_by` | source was produced by target (a tool/agent) |
| `maintained_by` | source is maintained by target (an org/agent) |

Additional edge semantics MUST NOT be invented under these names; new types are
added via the [RFC process](./08-conformance.md). Publishers needing private edge
semantics SHOULD encode them in `extensions`.

## Graph construction

The union of all edges across all origins forms the global graph. In practice:

- An origin's edges are discoverable through its objects and standalone edge
  files (linked from `catalog`/`feeds`).
- Registries aggregate edges across origins, enabling cross-origin traversal
  (e.g. a Vercel skill `depends_on` a Node.js capability published by nodejs.org).
- An edge MAY point to an AKID that is not yet resolvable locally; such targets
  are **unresolved nodes**. The build tool reports them, and registries fill them
  in as origins publish. This is what makes day-one bootstrapping possible:
  edges can be asserted before their targets exist.

## Traversal

A `graph` endpoint (advertised in the manifest's `endpoints.graph`, format in
v0.2) lets an agent traverse from an AKID along edge types, with score-aware
ranking. Until then, agents traverse by resolving `relationships` on each object
and following `to` AKIDs.

## Example

The seed graph in this repo:

```
docker:run-container ──uses──▶ docker:docker-cli
vercel:deploy-nextjs ──depends_on──▶ nodejs:node           (unresolved target)
openakp:protocol-overview ──references──▶ openakp:discovery-manifest
anthropic:messages-api ──built_with──▶ python:python       (unresolved target)
```

Build it and inspect the nodes/edges:

```bash
node tools/build-catalog.mjs   # writes examples/dist/graph.json
```
