"""Canonical content digest.

The canonicalization is byte-compatible with the reference JS implementation
(``tools/lib/akid.mjs`` and ``@openakp/sdk``) so digests match across languages:
keys are sorted, the ``digest`` field is excluded, there is no insignificant
whitespace, and numbers/strings are serialized the way JS ``JSON.stringify`` does.
"""
from __future__ import annotations

import hashlib
import json


def _num(n) -> str:
    # Match JS Number->String: integral floats render without a trailing ".0".
    if isinstance(n, bool):  # bool is a subclass of int — handle first
        return "true" if n else "false"
    if isinstance(n, int):
        return str(n)
    if n != n:  # NaN
        return "null"
    if n in (float("inf"), float("-inf")):
        return "null"
    if n == int(n) and abs(n) < 1e16:
        return str(int(n))
    return repr(n)


def canonicalize(value) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return _num(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonicalize(v) for v in value) + "]"
    if isinstance(value, dict):
        keys = sorted(k for k in value.keys() if k != "digest")
        return "{" + ",".join(
            json.dumps(k, ensure_ascii=False, separators=(",", ":")) + ":" + canonicalize(value[k])
            for k in keys
        ) + "}"
    raise TypeError(f"cannot canonicalize {type(value)!r}")


def digest_object(obj) -> str:
    h = hashlib.sha256(canonicalize(obj).encode("utf-8")).hexdigest()
    return f"sha256-{h}"


def verify_digest(obj: dict) -> bool:
    if not obj.get("digest"):
        return False
    return digest_object(obj) == obj["digest"]
