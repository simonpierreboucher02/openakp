# @openakp/sdk — OpenAKP TypeScript SDK

The official TypeScript/JavaScript client for the
[Open Agent Knowledge Protocol](https://openakp.org).

> Requires Node ≥ 22 (the source is distributed as `.ts` and runs directly via
> Node's type-stripping; no build step in this reference layout).

## What it does

- **AKIDs** — `parseAkid`, `formatAkid`, `baseAkid`, `isAkid`,
  `namespaceToDomain`, `domainToNamespace`.
- **Digests** — `digestObject`, `verifyDigest`, `canonicalize` (byte-compatible
  with the Python SDK and the repo tooling).
- **Scoring** — `qualityScore`, `freshness` (mirrors `spec/05-scoring.md`).
- **Client** — `OpenAKPClient`: discovery, AKID resolution, and registry search.

## Usage

```ts
import { OpenAKPClient, parseAkid, qualityScore } from "@openakp/sdk";

const client = new OpenAKPClient({ registry: "https://registry.openakp.org" });

// 1. Discover an origin (verifies namespace ↔ domain binding)
const manifest = await client.discover("openakp.org");

// 2. Resolve an AKID to its object (enforces digest integrity when present)
const skill = await client.resolveObject("akp:com.docker:skill:run-container@1.0.0");

// 3. Search the registry — returns structured objects, not web pages
const { results } = await client.search("deploy nextjs", { type: "skill", limit: 10 });
results.sort((a, b) => (qualityScore(b.scores) ?? 0) - (qualityScore(a.scores) ?? 0));
```

The client takes an optional `fetch` so it is trivially testable and works in any
runtime with a fetch-compatible function.

## Test

```bash
node test/sdk.test.ts
```
