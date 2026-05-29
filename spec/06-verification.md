# 06 — Verification

The defining innovation of OpenAKP is that knowledge is not merely published —
it is **continuously tested**. A skill that claims to deploy Next.js is only as
valuable as the evidence that it still works today. The **verification network**
produces that evidence, and the `verification` [score](./05-scoring.md) summarizes
it.

## What gets verified

Any object with executable `validation` can be verified — primarily **skills**
and **workflows**. A verifier:

1. Resolves the object (pinned by `@version`, ideally `#digest`).
2. Provisions the declared `environment` and `inputs`.
3. Runs the object's `steps`.
4. Runs the object's `validation` checks.
5. Emits a **verification record**.

Knowledge and capability objects can be verified more weakly (e.g. link
liveness, schema conformance of a linked OpenAPI doc, reachability of a
`baseUrl`).

## The verification record

Schema:
[`verification.schema.json`](../schemas/verification.schema.json). A record is a
standalone, attributable document:

```json
{
  "akp": "0.1",
  "subject": "akp:com.docker:skill:run-container@1.0.0#sha256-…",
  "verifier": { "name": "openakp-verifier", "kind": "network", "domain": "verify.openakp.org" },
  "outcome": "passed",
  "ranAt": "2027-01-14T09:00:00Z",
  "duration": "PT42S",
  "environment": { "os": "linux", "arch": "arm64", "runtime": "docker-27" },
  "checks": [
    { "check": "Container is running", "passed": true },
    { "check": "Service responds on the mapped port", "passed": true }
  ],
  "sampleSize": 1
}
```

| Field | Meaning |
|-------|---------|
| `subject` | AKID verified. SHOULD pin `@version` and `#digest` so the record is unambiguous. |
| `verifier` | Who ran it (`agent`/`ci`/`human`/`network`), with optional AKID & domain. |
| `outcome` | `passed` \| `failed` \| `error` \| `skipped` \| `partial`. |
| `ranAt`, `duration`, `environment` | When/how long/where. |
| `checks[]` | Per-`validation` results. |
| `sampleSize` / `successes` | For records that aggregate many trials. |
| `logUri` | Full log / [replay](#execution-replay). |
| `signature` | Optional verifier signature (v0.2+). |

Records are linked to their subject via a `validated_by`
[relationship](./04-relationships.md), typically asserted by the verifier (a
third party), not the publisher.

## Trust model

Verification is only meaningful if records are **attributable** and **diverse**:

- Each record names its `verifier`; consumers weight verifiers by their own
  reputation.
- The `verification` score SHOULD draw on records from **multiple independent
  verifiers** — a publisher verifying its own skill is the weakest signal, an
  independent network the strongest.
- Pinning `#digest` prevents a record from being silently re-attributed to
  changed content.

This mirrors adversarial review: a claim survives because independent parties
tried to break it and could not.

## The network

The OpenAKP verification network is a set of verifiers (CI systems, agents, and
dedicated nodes) that continuously pick objects — prioritizing the popular, the
stale, and the recently changed — execute their validations in sandboxed
environments, and publish records. An origin advertises where its results live
via the manifest's `verification` block:

```json
"verification": { "endpoint": "https://example.com/akp/verification", "network": "https://verify.openakp.org" }
```

The network **protocol** (job distribution, sandboxing requirements, result
aggregation, anti-gaming) is reserved for v0.3; v0.1 fixes only the **record
format** so verifiers can begin emitting compatible evidence now.

## Execution replay

A richer artifact than a pass/fail record is a **replay**: the full ordered
trace of a successful execution — each step's command, output, errors
encountered, and fixes applied. Replays let future agents *learn from* prior
executions rather than re-deriving them. The replay format builds on the
execution layer and is specified alongside it in v0.3; until then, `logUri` MAY
point to an implementation-defined replay.
