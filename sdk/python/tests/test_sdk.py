"""Tests for the openakp Python SDK. Run: python3 tests/test_sdk.py"""
import json
import os
import subprocess
import sys
from pathlib import Path

# Make the package importable without installation.
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
REPO = HERE.parents[2]

from openakp import (  # noqa: E402
    parse_akid, format_akid, base_akid, is_akid,
    namespace_to_domain, domain_to_namespace,
    digest_object, verify_digest, quality_score, freshness,
    OpenAKPClient, OpenAKPError,
)

_passed = 0
_failed = 0


def test(name):
    def deco(fn):
        global _passed, _failed
        try:
            fn()
            _passed += 1
            print(f"  \033[32m✓\033[0m {name}")
        except Exception as e:  # noqa: BLE001
            _failed += 1
            print(f"  \033[31m✗ {name}\033[0m\n    {e}")
    return deco


def read(rel):
    return json.loads((REPO / rel).read_text())


print("\nopenakp (python)\n")


@test("parse_akid / format_akid round-trip")
def _():
    p = parse_akid("akp:com.docker:skill:run-container@1.0.0")
    assert p.namespace == "com.docker"
    assert p.type == "skill"
    assert p.name == "run-container"
    assert p.version == "1.0.0"
    assert format_akid(p.namespace, p.type, p.name, p.version) == "akp:com.docker:skill:run-container@1.0.0"


@test("parse_akid rejects bad input; is_akid")
def _():
    try:
        parse_akid("docker/run")
        raise AssertionError("should have raised")
    except ValueError:
        pass
    assert is_akid("akp:com.docker:skill:run-container@1.0.0") is True
    assert is_akid("nope") is False


@test("base_akid strips version + digest")
def _():
    assert base_akid("akp:com.docker:skill:run-container@1.0.0") == "akp:com.docker:skill:run-container"


@test("namespace <-> domain conversion")
def _():
    assert namespace_to_domain("com.anthropic") == "anthropic.com"
    assert domain_to_namespace("openakp.org") == "org.openakp"


@test("digest matches the Node reference (cross-language consistency)")
def _():
    obj_path = REPO / "examples/objects/skill/docker-run-container.json"
    obj = json.loads(obj_path.read_text())
    # Reference digest from the repo's JS tooling.
    code = (
        "const m=await import('file://" + str(REPO / "tools/lib/akid.mjs") + "');"
        "const {readFileSync}=await import('node:fs');"
        f"const o=JSON.parse(readFileSync('{obj_path}','utf8'));"
        "process.stdout.write(m.digestObject(o));"
    )
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", code],
        capture_output=True, text=True,
    )
    if proc.returncode != 0:
        raise AssertionError(f"node reference failed: {proc.stderr.strip()}")
    ref = proc.stdout.strip()
    assert digest_object(obj) == ref, f"py={digest_object(obj)} node={ref}"


@test("verify_digest detects tampering")
def _():
    obj = read("examples/objects/capability/docker-cli.json")
    obj["digest"] = digest_object(obj)
    assert verify_digest(obj) is True
    obj["name"] = "Tampered"
    assert verify_digest(obj) is False


@test("quality_score = weighted mean over present signals")
def _():
    assert quality_score(None) is None
    assert quality_score({}) is None
    assert quality_score({"confidence": 1}) == 1
    q = quality_score({"verification": 1, "confidence": 0})
    assert 0.5 < q < 0.6  # 0.30 / (0.30 + 0.25)


@test("freshness decays by half-life")
def _():
    from datetime import datetime, timezone
    now = datetime(2026, 6, 1, tzinfo=timezone.utc)
    assert abs(freshness("2025-12-03T00:00:00Z", 180, now) - 0.5) < 0.02
    assert freshness("2030-01-01T00:00:00Z", 180, now) == 1.0


# ---- Client with a mock fetch ----
def mock_fetch(routes):
    def fetch(url, headers):
        if url in routes:
            return routes[url]
        raise OpenAKPError(f"GET {url} -> 404")
    return fetch


@test("discover() verifies namespace binding")
def _():
    manifest = read("examples/.well-known/openakp.json")
    client = OpenAKPClient(fetch=mock_fetch(
        {"https://openakp.org/.well-known/openakp.json": manifest}))
    assert client.discover("openakp.org")["namespace"] == "org.openakp"


@test("discover() rejects a binding mismatch")
def _():
    manifest = {**read("examples/.well-known/openakp.json"), "namespace": "com.evil"}
    client = OpenAKPClient(fetch=mock_fetch(
        {"https://openakp.org/.well-known/openakp.json": manifest}))
    try:
        client.discover("openakp.org")
        raise AssertionError("should have raised")
    except OpenAKPError:
        pass


@test("resolve_object() uses endpoints.object template")
def _():
    skill = read("examples/objects/skill/docker-run-container.json")
    akid = "akp:com.docker:skill:run-container@1.0.0"
    import urllib.parse
    enc = urllib.parse.quote(akid, safe="")
    dm = {"akp": "0.1", "publisher": {"domain": "docker.com"}, "namespace": "com.docker",
          "updated": "x", "endpoints": {"object": "https://docker.com/akp/{akid}"}}
    client = OpenAKPClient(enforce_digest=False, fetch=mock_fetch({
        "https://docker.com/.well-known/openakp.json": dm,
        f"https://docker.com/akp/{enc}": skill,
    }))
    obj = client.resolve_object(akid)
    assert obj["id"] == akid and obj["type"] == "skill"


@test("resolve_object() enforces digest integrity")
def _():
    skill = read("examples/objects/skill/docker-run-container.json")
    signed = {**skill, "digest": digest_object(skill)}
    tampered = {**signed, "name": "Hacked"}
    akid = "akp:com.docker:skill:run-container@1.0.0"
    import urllib.parse
    enc = urllib.parse.quote(akid, safe="")
    dm = {"akp": "0.1", "publisher": {"domain": "docker.com"}, "namespace": "com.docker",
          "updated": "x", "endpoints": {"object": "https://docker.com/akp/{akid}"}}
    client = OpenAKPClient(fetch=mock_fetch({
        "https://docker.com/.well-known/openakp.json": dm,
        f"https://docker.com/akp/{enc}": tampered,
    }))
    try:
        client.resolve_object(akid)
        raise AssertionError("should have raised")
    except OpenAKPError:
        pass


@test("search() hits the registry /v0/search endpoint")
def _():
    results = {"results": [{"id": "akp:com.docker:skill:run-container@1.0.0",
                            "type": "skill", "name": "Run a Container", "version": "1.0.0"}]}
    client = OpenAKPClient(registry="https://registry.openakp.org", fetch=mock_fetch(
        {"https://registry.openakp.org/v0/search?q=docker&limit=5": results}))
    r = client.search("docker", limit=5)
    assert len(r["results"]) == 1 and r["results"][0]["name"] == "Run a Container"


print(f"\n\033[{'31mFAILED' if _failed else '32m' + str(_passed) + ' passed'}\033[0m\n")
sys.exit(1 if _failed else 0)
