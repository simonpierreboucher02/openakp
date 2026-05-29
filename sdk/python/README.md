# openakp — OpenAKP Python SDK

The official Python client for the
[Open Agent Knowledge Protocol](https://openakp.org). **Zero dependencies**
(standard library only). Requires Python ≥ 3.10.

## What it does

- **AKIDs** — `parse_akid`, `format_akid`, `base_akid`, `is_akid`,
  `namespace_to_domain`, `domain_to_namespace`.
- **Digests** — `digest_object`, `verify_digest`, `canonicalize`
  (byte-compatible with the TypeScript SDK and the repo tooling).
- **Scoring** — `quality_score`, `freshness` (mirrors `spec/05-scoring.md`).
- **Client** — `OpenAKPClient`: discovery, AKID resolution, registry search.

## Usage

```python
from openakp import OpenAKPClient, quality_score

client = OpenAKPClient(registry="https://registry.openakp.org")

# 1. Discover an origin (verifies namespace <-> domain binding)
manifest = client.discover("openakp.org")

# 2. Resolve an AKID to its object (enforces digest integrity when present)
skill = client.resolve_object("akp:com.docker:skill:run-container@1.0.0")

# 3. Search the registry — returns structured objects, not web pages
res = client.search("deploy nextjs", type="skill", limit=10)
res["results"].sort(key=lambda o: quality_score(o.get("scores")) or 0, reverse=True)
```

`OpenAKPClient` accepts a `fetch=` callable `(url, headers) -> dict` so it is
trivially testable and swappable (e.g. for `requests`/`httpx`).

## Test

```bash
python3 tests/test_sdk.py
```
