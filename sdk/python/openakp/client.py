"""OpenAKPClient — discovery, resolution, and registry search over HTTP(S)."""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Callable

from .akid import parse_akid, namespace_to_domain
from .digest import verify_digest


class OpenAKPError(Exception):
    pass


# A fetch implementation takes (url, headers) and returns a parsed JSON object,
# raising OpenAKPError on a non-success response. Override it for tests.
FetchLike = Callable[[str, dict], object]


def _default_fetch(url: str, headers: dict) -> object:
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310
            if resp.status >= 400:
                raise OpenAKPError(f"GET {url} -> {resp.status}")
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:  # type: ignore[attr-defined]
        raise OpenAKPError(f"GET {url} -> {e.code}") from e


class OpenAKPClient:
    def __init__(self, fetch: FetchLike | None = None, registry: str | None = None,
                 enforce_digest: bool = True, headers: dict | None = None):
        self._fetch = fetch or _default_fetch
        self.registry = registry
        self.enforce_digest = enforce_digest
        self.headers = {"Accept": "application/json", **(headers or {})}
        self._manifest_cache: dict[str, dict] = {}

    def _get(self, url: str) -> object:
        return self._fetch(url, self.headers)

    def discover(self, domain: str) -> dict:
        """Fetch & cache an origin's manifest, verifying namespace↔domain binding."""
        host = domain.replace("https://", "").replace("http://", "").split("/")[0]
        if host in self._manifest_cache:
            return self._manifest_cache[host]
        manifest = self._get(f"https://{host}/.well-known/openakp.json")
        assert isinstance(manifest, dict)
        ns = manifest.get("namespace")
        if ns and namespace_to_domain(ns) != host:
            raise OpenAKPError(
                f"namespace binding mismatch: {ns} -> {namespace_to_domain(ns)} != {host}"
            )
        self._manifest_cache[host] = manifest
        return manifest

    def resolve_object(self, akid: str) -> dict:
        """Resolve an AKID to its object document, enforcing digest integrity."""
        parsed = parse_akid(akid)
        domain = namespace_to_domain(parsed.namespace)
        obj: dict | None = None

        try:
            manifest = self.discover(domain)
            tmpl = (manifest.get("endpoints") or {}).get("object")
            if tmpl:
                url = tmpl.replace("{akid}", urllib.parse.quote(akid, safe=""))
                got = self._get(url)
                obj = got if isinstance(got, dict) else None
        except OpenAKPError:
            pass  # fall through to registry

        if obj is None and self.registry:
            obj = self.registry_resolve(akid)
        if obj is None:
            raise OpenAKPError(f"could not resolve {akid} (no origin endpoint or registry)")

        if self.enforce_digest and (obj.get("digest") or parsed.digest):
            if not verify_digest(obj):
                raise OpenAKPError(f"digest mismatch for {akid}")
            if parsed.digest and obj.get("digest") != parsed.digest:
                raise OpenAKPError(f"requested digest {parsed.digest} != resolved {obj.get('digest')}")
        return obj

    def registry_resolve(self, akid: str, registry: str | None = None) -> dict:
        registry = registry or self.registry
        if not registry:
            raise OpenAKPError("no registry configured")
        url = f"{registry.rstrip('/')}/v0/objects/{urllib.parse.quote(akid, safe='')}"
        got = self._get(url)
        if not isinstance(got, dict):
            raise OpenAKPError(f"registry returned non-object for {akid}")
        return got

    def search(self, query: str, *, type: str | None = None, tag: str | None = None,
               publisher: str | None = None, limit: int | None = None,
               registry: str | None = None) -> dict:
        registry = registry or self.registry
        if not registry:
            raise OpenAKPError("no registry configured for search()")
        params = {"q": query}
        if type:
            params["type"] = type
        if tag:
            params["tag"] = tag
        if publisher:
            params["publisher"] = publisher
        if limit:
            params["limit"] = str(limit)
        qs = urllib.parse.urlencode(params)
        got = self._get(f"{registry.rstrip('/')}/v0/search?{qs}")
        if not isinstance(got, dict):
            raise OpenAKPError("registry search returned a non-object")
        return got

    def catalog(self, domain: str) -> list:
        manifest = self.discover(domain)
        cat = manifest.get("catalog")
        if not cat:
            raise OpenAKPError(f"{domain} publishes no catalog")
        data = self._get(cat)
        if isinstance(data, dict):
            return data.get("objects", [])
        return data if isinstance(data, list) else []
