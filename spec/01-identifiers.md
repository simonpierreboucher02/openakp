# 01 — Identifiers (AKID)

Every OpenAKP object is named by an **AKID** (OpenAKP Identifier): a globally
unique, human-readable, content-addressable name.

## Grammar

```abnf
akid        = "akp:" namespace ":" type ":" name [ "@" version ] [ "#" digest ]

namespace   = label *( "." label )          ; reverse-DNS, e.g. com.docker
label       = ALPHA-DIGIT *( ALPHA-DIGIT / "-" ) ALPHA-DIGIT / ALPHA-DIGIT
type        = "knowledge" / "skill" / "workflow" / "capability"
            / "organization" / "agent" / "dataset" / "model" / "relationship"
name        = slug                           ; lowercase, hyphen-separated
version     = semver                          ; e.g. 1.0.0, 2.3.1-beta.1
digest      = "sha256-" 64HEXDIG              ; digest of the canonical object
```

Examples:

```
akp:com.docker:skill:run-container@1.0.0
akp:com.anthropic:capability:messages-api@1.2.0
akp:org.openakp:knowledge:protocol-overview@0.1.0
akp:com.vercel:skill:deploy-nextjs@1.0.0#sha256-9f86d0...c2c
```

The canonical regular expression is normative and lives in
[`schemas/common.schema.json`](../schemas/common.schema.json) under
`$defs/akid`.

## The namespace is reverse-DNS and provable

The `namespace` component is a **reverse-DNS** name. The AKID
`akp:com.docker:...` claims to be published by the owner of `docker.com`.

This claim is **provable**: an agent reverses the namespace to a domain
(`com.docker` → `docker.com`) and fetches
`https://docker.com/.well-known/openakp.json`. If that manifest's `namespace`
field equals the claimed namespace (and, in v0.2+, the object's signature
verifies against the manifest's published key), the claim holds.

This is the same trust model as the web: **authority follows domain ownership.**
No central registrar issues namespaces.

> Reverse-DNS maps to a domain by reversing dot-separated labels:
> `com.anthropic` ↔ `anthropic.com`, `org.openakp` ↔ `openakp.org`.
> Helpers `namespaceToDomain` / `domainToNamespace` are in
> [`tools/lib/akid.mjs`](../tools/lib/akid.mjs).

### Sub-namespaces

A publisher MAY use deeper namespaces it controls — e.g.
`com.github.sindresorhus` for a user's repos, or `com.example.team-a`. The
binding rule is: the **registrable domain** formed from the namespace MUST be
controlled by the publisher. Generators that cannot prove a domain SHOULD fall
back to a `com.github.<owner>` style namespace and mark provenance as
`generated`.

## Versioning

`version` is a [Semantic Version](https://semver.org). Within a namespace+type,
`name@version` MUST be **immutable** once published: re-publishing the same
`name@version` with different content is a protocol violation. Publish a new
version instead.

- Omitting `@version` denotes "the latest stable version" and MUST only be used
  in contexts where late resolution is acceptable (search, display). Stored
  relationships SHOULD pin a version.

## Content addressing with `#digest`

The optional `#digest` suffix pins an AKID to an exact byte-content via a
SHA-256 of the object's **canonical form**:

- Canonicalization: recursively sort object keys, **exclude the `digest` field
  itself**, and serialize with no insignificant whitespace (see `canonicalize`
  in [`tools/lib/akid.mjs`](../tools/lib/akid.mjs)).
- The digest is `sha256-` followed by the lowercase hex digest.
- An object MAY carry its own digest in the top-level `digest` field; consumers
  recompute it to verify integrity.

A reference with a digest is **immutable and verifiable**; a reference without
one trusts the publisher's version immutability.

## Resolution

Given an AKID, an agent resolves it to an object document by, in order:

1. **Manifest endpoint** — fetch the publisher's manifest (from the namespace's
   domain), and use its `endpoints.object` URL template, substituting `{akid}`.
2. **Registry** — query a registry the agent trusts (see [Registry](./07-registry.md)).
3. **Catalog** — fetch the publisher's `catalog`/`feeds` and find the entry.

If a digest is present, the resolved object's recomputed digest MUST match or the
object MUST be rejected.
