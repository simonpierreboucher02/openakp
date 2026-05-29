# OpenAKP Specification — v0.1 (draft)

This directory is the **normative** specification of the Open Agent Knowledge
Protocol. The JSON Schemas under [`../schemas`](../schemas) are part of the
normative definition; where prose and schema disagree, the schema governs the
*shape* of documents and the prose governs their *meaning*.

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT**, and **MAY**
are to be interpreted as described in [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119).

## Reading order

| # | Document | Defines |
|---|----------|---------|
| 00 | [Overview](./00-overview.md) | The problem, the model, the layered architecture, the roadmap |
| 01 | [Identifiers (AKID)](./01-identifiers.md) | The globally unique identifier grammar and domain binding |
| 02 | [Objects](./02-objects.md) | The common envelope and the four first-class object types |
| 03 | [Discovery](./03-discovery.md) | `/.well-known/openakp.json` and how agents resolve objects |
| 04 | [Relationships](./04-relationships.md) | The typed-edge model and the knowledge graph |
| 05 | [Scoring](./05-scoring.md) | Confidence, freshness, verification, and other quality signals |
| 06 | [Verification](./06-verification.md) | The distributed verification network and result records |
| 07 | [Registry](./07-registry.md) | Federated registries and the registry API surface |
| 08 | [Conformance](./08-conformance.md) | Conformance levels, versioning, and the RFC process |

## Status

`v0.1` is a **draft**. It is intended to be stable enough to build on, but
breaking changes MAY occur before `v1.0`. Versioning policy is in
[Conformance](./08-conformance.md).
