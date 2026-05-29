"""openakp — the official OpenAKP Python SDK (v0.1).

Discovery, resolution, AKIDs, canonical digests, and registry search for the
Open Agent Knowledge Protocol.
"""
from .akid import (
    ParsedAkid, parse_akid, is_akid, format_akid, base_akid,
    namespace_to_domain, domain_to_namespace,
)
from .digest import canonicalize, digest_object, verify_digest
from .scoring import QUALITY_WEIGHTS, quality_score, freshness
from .client import OpenAKPClient, OpenAKPError

AKP_VERSION = "0.1"

__all__ = [
    "ParsedAkid", "parse_akid", "is_akid", "format_akid", "base_akid",
    "namespace_to_domain", "domain_to_namespace",
    "canonicalize", "digest_object", "verify_digest",
    "QUALITY_WEIGHTS", "quality_score", "freshness",
    "OpenAKPClient", "OpenAKPError", "AKP_VERSION",
]
