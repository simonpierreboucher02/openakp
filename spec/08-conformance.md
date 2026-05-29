# 08 — Conformance & Governance

## Conformance levels

An implementation declares conformance at one or more of these levels.

### Publisher conformance

An origin is a **conformant publisher** if:

- **P1 (Discoverable)** — it serves a valid `/.well-known/openakp.json` (passes
  `manifest.schema.json`) over HTTPS.
- **P2 (Resolvable)** — every object it lists in `feeds`/`catalog` is a valid
  object (passes the schema for its `type`), and its AKID `namespace` reverses to
  the serving domain.
- **P3 (Addressable)** — it provides a working `endpoints.object` template, or a
  catalog from which every advertised AKID resolves.
- **P4 (Signed)** — *(v0.2)* objects are signed per the manifest's `signing`
  block.

A publisher MUST meet P1–P3 to claim conformance. P4 is additive.

### Consumer conformance

An agent/library is a **conformant consumer** if it:

- **C1** — performs [discovery](./03-discovery.md) via the manifest and respects
  `policy` (license, attribution, rate limits).
- **C2** — verifies AKID/namespace/domain binding before trusting an object.
- **C3** — recomputes `#digest` when present and rejects mismatches.
- **C4** — incorporates [scores](./05-scoring.md) into selection and, before
  high-`riskLevel` actions, weights [verification](./06-verification.md) evidence.

### Registry conformance

A registry is conformant if it exposes the v0.1 read endpoints in
[Registry](./07-registry.md), preserves each object's `publisher` and `digest`,
and never presents an object under a namespace its origin cannot prove.

## Validation as the conformance oracle

The normative schemas in [`../schemas`](../schemas) are the machine-checkable
definition of object/manifest validity. The reference
[validator](../tools/validate.mjs) is the conformance oracle for document shape:

```bash
npm run validate           # all of examples/
node tools/validate.mjs <path>
```

Document shape (schema) is necessary but not sufficient for conformance; the
behavioral requirements (binding, digests, scoring) above also apply.

## Versioning

- The spec uses `MAJOR.MINOR` (the `akp` field), e.g. `0.1`.
- Within `0.x`, **MINOR** versions MAY introduce breaking changes (this is a
  draft series). From `1.0`, breaking changes require a **MAJOR** bump.
- Objects declare the version they conform to in `akp`. Consumers MUST reject
  objects whose MAJOR they do not implement and SHOULD accept higher MINORs
  within a known MAJOR, ignoring unknown fields **only** within `extensions`
  (recall object schemas are otherwise closed).
- Object **content** versions (the AKID `@version`) are independent of the spec
  version and follow [semver](./01-identifiers.md#versioning).

## Extensions

Forward-compatible customization goes in the `extensions` object with
reverse-DNS-prefixed keys, e.g.:

```json
"extensions": { "com.example.internal": { "costCenter": "AI-1" } }
```

Consumers that do not understand an extension MUST ignore it. Extensions MUST NOT
be used to override the meaning of standard fields.

## Governance

OpenAKP is intended to evolve as an **open standard** under the **OpenAKP
Foundation**, not a single vendor's product.

- **RFC process** — substantive changes (new object types, edge types, endpoint
  formats, breaking changes) are proposed as RFCs, discussed in the open, and
  accepted by a standards committee. Each RFC references the spec version it
  targets.
- **Working groups** — focused on areas such as Protocol, Verification,
  Registry/Federation, and Knowledge Population.
- **Reference implementation** — this repository hosts the reference schemas and
  tooling; it tracks the accepted spec and is not itself the standard.
- **Stability pledge** — at `1.0`, the protocol layer (identifiers, envelope,
  discovery) carries a backward-compatibility commitment within the MAJOR.

Until the Foundation is formally constituted, this draft and its schemas serve as
the working baseline. Proposals and issues should be filed against this
repository.
