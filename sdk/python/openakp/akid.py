"""OpenAKP Identifier (AKID) parsing & domain binding.

Grammar: ``akp:<namespace>:<type>:<name>[@<version>][#<digest>]``
"""
from __future__ import annotations

import re
from dataclasses import dataclass

_TYPES = {
    "knowledge", "skill", "workflow", "capability",
    "organization", "agent", "dataset", "model", "relationship",
}

_AKID_RE = re.compile(
    r"^akp:([a-z0-9][a-z0-9.-]*[a-z0-9]):([a-z]+):"
    r"([a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9])"
    r"(?:@([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?))?"
    r"(?:#(sha256-[0-9a-f]{64}))?$"
)


@dataclass(frozen=True)
class ParsedAkid:
    namespace: str
    type: str
    name: str
    version: str | None = None
    digest: str | None = None


def parse_akid(akid: str) -> ParsedAkid:
    m = _AKID_RE.match(akid)
    if not m:
        raise ValueError(f"invalid AKID: {akid}")
    namespace, type_, name, version, digest = m.groups()
    if type_ not in _TYPES:
        raise ValueError(f"invalid AKID type: {type_}")
    return ParsedAkid(namespace, type_, name, version, digest)


def is_akid(value: str) -> bool:
    try:
        parse_akid(value)
        return True
    except ValueError:
        return False


def format_akid(namespace: str, type: str, name: str,
                version: str | None = None, digest: str | None = None) -> str:
    s = f"akp:{namespace}:{type}:{name}"
    if version:
        s += f"@{version}"
    if digest:
        s += f"#{digest}"
    return s


def base_akid(akid: str) -> str:
    """Strip ``@version`` and ``#digest``."""
    p = parse_akid(akid)
    return f"akp:{p.namespace}:{p.type}:{p.name}"


def namespace_to_domain(ns: str) -> str:
    """Reverse-DNS namespace -> domain. ``com.docker`` -> ``docker.com``."""
    return ".".join(reversed(ns.split(".")))


def domain_to_namespace(domain: str) -> str:
    """Domain -> reverse-DNS namespace. ``docker.com`` -> ``com.docker``."""
    return ".".join(reversed(domain.split(".")))
