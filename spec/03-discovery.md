# 03 — Discovery

Discovery is how an agent goes from *a domain* (or nothing) to *the OpenAKP
objects available there*. It mirrors the web's existing well-known mechanisms.

## The discovery manifest

Every OpenAKP-enabled origin MUST serve a **discovery manifest** at:

```
https://<domain>/.well-known/openakp.json
```

This is the OpenAKP equivalent of `robots.txt` + `sitemap.xml` + `openapi.json`.
It is the single entry point an agent fetches. Schema:
[`manifest.schema.json`](../schemas/manifest.schema.json). Example:
[`examples/.well-known/openakp.json`](../examples/.well-known/openakp.json).

### Manifest fields

| Field | Req | Meaning |
|-------|-----|---------|
| `akp` | ✔ | Spec version. |
| `publisher` | ✔ | `{ domain, name?, akid?, url? }`. |
| `updated` | ✔ | When the manifest last changed. |
| `namespace` | | The reverse-DNS namespace this origin owns; MUST correspond to the serving domain. |
| `description` | | One-line description of the origin's knowledge. |
| `counts` | | `{ knowledge, skill, workflow, capability, relationship }` totals. |
| `catalog` | | URL of the full, paginated object index. |
| `feeds` | | Per-type listing URLs (`knowledge`/`skill`/`workflow`/`capability`). |
| `endpoints` | | `{ object, search?, graph? }` live endpoints (see below). |
| `registries` | | Registries this origin publishes/mirrors to. |
| `verification` | | Where verification results live (`endpoint`, `network`). |
| `signing` | | `{ algorithm, publicKey?, keyUri? }` for object signatures (v0.2+). |
| `policy` | | Consumer guidance: `license`, `attribution`, `rateLimit`, `contact`. |

### The `object` endpoint template

`endpoints.object` is a URL **template** containing the literal `{akid}`:

```json
"endpoints": { "object": "https://openakp.org/akp/objects/{akid}" }
```

To resolve an AKID, an agent percent-encodes the AKID and substitutes it for
`{akid}`. The response MUST be the object document for that AKID.

## The discovery algorithm

To discover and resolve knowledge for a domain `D`:

1. **Fetch** `https://D/.well-known/openakp.json`.
   - `200` with a valid manifest → continue.
   - `404`/invalid → the origin is not OpenAKP-enabled; fall back to the human
     layer or a registry.
2. **Verify binding** — if `namespace` is present, confirm it reverses to `D`.
   Objects whose AKID namespace does not match SHOULD be treated as unverified.
3. **Enumerate** — read `counts`, then `feeds`/`catalog` to list objects, or use
   `endpoints.search` to query directly.
4. **Resolve** specific objects via `endpoints.object` (preferred), the catalog,
   or a registry.
5. **Trust** — apply [scores](./05-scoring.md) and (v0.2+) verify signatures
   against `signing` before acting on a skill/workflow.

## The catalog and feeds

- **`catalog`** points to a single index of all objects. It SHOULD return object
  summaries (the shape produced by
  [`build-catalog.mjs`](../tools/build-catalog.mjs): `id`, `type`, `name`,
  `summary`, `version`, `publisher`, `tags`, `scores`, `digest`) and SHOULD
  support pagination (format defined in v0.2).
- **`feeds`** are the same, partitioned by type, for agents that only want e.g.
  skills.

A static origin MAY publish `catalog.json` and per-type feed files directly; a
dynamic origin MAY back them with a service. The reference build tool generates a
conformant `catalog.json` and `graph.json` from a directory of objects.

## Relationship to MCP and OpenAPI

OpenAKP is **complementary** to the Model Context Protocol and OpenAPI:

- A capability whose `interface` is `mcp` describes an MCP server; an agent can
  discover it via OpenAKP and then connect over MCP.
- A capability MAY link its source `openapi` document. OpenAKP adds identity,
  relationships, scoring, and verification *around* these descriptions.

Discovery answers "what exists and can I trust it?"; MCP/OpenAPI answer "how do I
call it?".
