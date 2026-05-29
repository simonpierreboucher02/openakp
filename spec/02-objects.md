# 02 — Objects

OpenAKP defines four first-class object types: **knowledge**, **skill**,
**workflow**, and **capability**. All share a **common envelope** and add
type-specific fields. Objects are JSON documents validated by the schemas in
[`../schemas`](../schemas).

## The common envelope

Defined normatively in
[`schemas/common.schema.json#/$defs/envelope`](../schemas/common.schema.json).

| Field | Req | Type | Meaning |
|-------|-----|------|---------|
| `akp` | ✔ | spec version | The OpenAKP version, e.g. `"0.1"`. |
| `id` | ✔ | AKID | The object's globally unique identifier. |
| `type` | ✔ | enum | `knowledge` \| `skill` \| `workflow` \| `capability`. MUST match the AKID's type. |
| `name` | ✔ | string | Human-readable title. |
| `version` | ✔ | semver | MUST match the AKID's version when the AKID carries one. |
| `publisher` | ✔ | object | `{ domain, name?, akid?, url? }`. `domain` MUST correspond to the AKID namespace. |
| `slug` | | slug | Short id component; SHOULD equal the AKID `name`. |
| `summary` | | string | One line (≤ 280 chars). |
| `description` | | markdown | Full description. |
| `authors` | | actor[] | Humans/agents/orgs credited. |
| `license` | | SPDX | License of the object's content. |
| `lang` | | BCP-47 | Natural language; default `en`. |
| `created` / `updated` | | timestamp | RFC 3339. `updated` feeds [freshness](./05-scoring.md). |
| `tags` | | slug[] | Discovery tags. |
| `scores` | | object | Dynamic quality signals; see [Scoring](./05-scoring.md). |
| `relationships` | | edge[] | Inline [graph edges](./04-relationships.md) from this object. |
| `embeddings` | | embedding[] | Optional vectors (model-keyed), inline or by URI. |
| `provenance` | | object | How the object was produced (`authored`/`generated`/…). |
| `digest` | | digest | Self-digest for integrity (see [Identifiers](./01-identifiers.md)). |
| `extensions` | | object | Namespaced custom fields. Keys SHOULD be reverse-DNS prefixed. |

All object schemas set `unevaluatedProperties: false`: a conformant object MUST
NOT contain fields outside the envelope, its type-specific fields, or
`extensions`.

## Knowledge

Structured information optimized for agents. Schema:
[`knowledge.schema.json`](../schemas/knowledge.schema.json).

Key fields beyond the envelope:

- `kind` — `documentation` \| `guide` \| `tutorial` \| `reference` \|
  `specification` \| `standard` \| `best-practice` \| `pattern` \| `playbook` \|
  `book` \| `paper` \| `faq` \| `concept`.
- `content` (**required**) — `{ format, body? , uri?, wordCount? }`. Exactly one
  of `body` (inline) or `uri` (external) MUST be present.
- `topics`, `audience`, `prerequisites`, `references`, `validUntil`.

A knowledge object is *informational*: it tells an agent *about* something. To
make something *doable*, use a skill.

## Skill

Executable knowledge — how to perform **one** task. Schema:
[`skill.schema.json`](../schemas/skill.schema.json). A skill is not a tutorial;
it is a structured, validatable procedure.

Required: `goal`, `steps`. Notable fields:

- `goal` — the outcome, stated as a result.
- `requirements` — preconditions that must hold.
- `dependencies` — other AKP objects this skill needs.
- `environment` — `{ os, shell, tools, network, privileges }`.
- `inputs` — typed parameters.
- `steps[]` — ordered `{ id, title, action, run?, expect?, onFailure?, optional? }`.
  `action` is natural language; `run` is the concrete command/code; `expect` is
  the observable success condition for that step.
- `validation[]` — `{ check, run?, expect }` confirming the **goal** was met.
  This is what the [verification network](./06-verification.md) executes.
- `outputs`, `failureModes[]` (`{ symptom, cause, recovery }`),
  `estimatedRuntime`, `estimatedCost`, `riskLevel`, `reversible`.

The split between `steps` (do the thing) and `validation` (prove it's done) is
deliberate: it is what lets skills be **automatically verified** rather than
merely trusted.

## Workflow

A multi-stage process composed of skills (and sub-workflows). Schema:
[`workflow.schema.json`](../schemas/workflow.schema.json).

Required: `goal`, `stages`. A `stage` is
`{ id, name, description?, skill?, dependsOn?, optional?, produces?, consumes? }`.

- Each stage MAY reference a `skill` (an AKID) it executes.
- `dependsOn` lists the stage `id`s that must complete first, forming a **DAG**.
  Stages with no dependencies among them MAY run in parallel; absent `dependsOn`,
  declaration order is the execution order.
- `produces`/`consumes` name the artifacts that flow between stages.

Workflows model end-to-end processes an agent can execute autonomously (e.g.
[publish-research-paper](../examples/objects/workflow/publish-research-paper.json)).

## Capability

What a service / API / tool / library / org can do. Schema:
[`capability.schema.json`](../schemas/capability.schema.json).

Required: `provider`, `interface`. Notable fields:

- `provider` — `{ name, kind, url?, repository? }`, where `kind` ∈ `api`, `cli`,
  `library`, `service`, `tool`, `agent`, `platform`.
- `interface` — `rest` \| `graphql` \| `grpc` \| `mcp` \| `cli` \| `library` \|
  `sdk` \| `webhook` \| `other`.
- `baseUrl`, `auth`, `operations[]` (name/method/path/parameters/returns),
  `openapi` (link to source), `installation`, `metrics`, `pricing`, `rateLimits`.

Capabilities are the bridge between OpenAKP and existing service descriptions:
the [`from-openapi`](../tools/generate/from-openapi.mjs) generator produces a
capability directly from an OpenAPI document.

## Authoring vs. generating

Objects may be hand-`authored` or machine-`generated` (the `provenance.method`
field records which). Generated objects carry a `generator` id and `sources` so
they can be regenerated and audited. The reference
[generation pipeline](../tools/generate) emits only schema-valid objects.

## Validation

Validate any object with the harness:

```bash
node tools/validate.mjs path/to/object.json
node tools/validate.mjs examples/        # the whole tree
```

The validator selects the schema from the object's `type`, and validates
manifests and relationship arrays by shape.
