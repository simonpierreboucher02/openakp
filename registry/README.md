# OpenAKP Reference Registry

A dependency-free implementation of the OpenAKP v0.1 registry read API
([spec/07-registry.md](../spec/07-registry.md)). It ingests a workspace of
objects, indexes them for search, aggregates the cross-object graph, and mirrors
verification records — the server side of what the [SDKs](../sdk) and
[CLI](../bin/openakp.mjs) talk to.

## Run

```bash
npm run registry                 # serves ./examples on :8787
node registry/server.mjs --root ./my-objects --port 9000
```

```
OpenAKP registry on http://localhost:8787  (7 objects, 5 edges)
```

## Endpoints

| Method & path | Returns |
|---------------|---------|
| `GET /.well-known/openakp.json` | the registry's own discovery manifest (with live counts) |
| `GET /v0/catalog` | every object as a summary |
| `GET /v0/search?q=&type=&tag=&publisher=&limit=&cursor=` | `{ results, total, cursor? }` — ranked by relevance then composite quality |
| `GET /v0/objects/{akid}` | the full object document (resolves version-less AKIDs to the latest) |
| `GET /v0/graph/{akid}?edge=&direction=out\|in\|both&depth=` | `{ root, nodes, edges }` |
| `GET /v0/verification/{akid}` | `{ records, aggregate: { verification, runs } }` |
| `POST /v0/objects` | ingest/upsert an object (requires `Authorization`; schema-validated, `422` on invalid) |

All responses are JSON with permissive CORS, so a browser app (e.g. the
[web homepage](../web)) can call it directly.

## Try it

```bash
curl 'localhost:8787/v0/search?q=docker&limit=2'
curl 'localhost:8787/v0/objects/akp:com.docker:skill:run-container'
curl 'localhost:8787/v0/graph/akp:com.docker:skill:run-container?direction=both&depth=2'
```

Or via the SDK:

```ts
const client = new OpenAKPClient({ registry: "http://localhost:8787" });
const { results } = await client.search("docker", { type: "skill" });
```

## Tests

```bash
npm run test:registry   # boots the server and drives it via raw HTTP + the TS SDK
```

## Scope (v0.1)

This is the **read** surface plus a minimal authenticated ingest. Federation
between registries, real publisher authentication / namespace-ownership
enforcement, persistence, and semantic (embedding) search are tracked for v0.2.
Today the index is in-memory and rebuilt from the workspace on start.
