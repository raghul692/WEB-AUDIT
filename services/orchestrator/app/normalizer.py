"""Canonical Finding Fingerprinting & Occurrence Persistence (IDN + sorted query)."""

from __future__ import annotations

import hashlib
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse


def normalize_asset_url(url: str) -> str:
    """Normalize asset URL deterministically (IDN punycode, lowercase, sorted query)."""
    parsed = urlparse((url or "").strip())
    if not parsed.scheme or not parsed.hostname:
        return (url or "").strip()
    scheme = parsed.scheme.lower()
    raw_host = parsed.hostname.lower().rstrip(".")
    try:
        host = raw_host.encode("idna").decode("ascii").lower()
    except UnicodeError:
        host = raw_host
    port = parsed.port
    if (scheme == "http" and port == 80) or (scheme == "https" and port == 443) or port is None:
        netloc = f"[{host}]" if ":" in host else host
    else:
        host_part = f"[{host}]" if ":" in host else host
        netloc = f"{host_part}:{port}"
    path = parsed.path or "/"
    query = ""
    if parsed.query:
        params = parse_qsl(parsed.query, keep_blank_values=True)
        params.sort(key=lambda x: (x[0], x[1]))
        query = urlencode(params)
    return urlunparse((scheme, netloc, path, "", query, ""))


def compute_finding_fingerprint(
    workspace_id: str,
    rule_id: str,
    asset_url: str,
    location_pointer: str = "",
) -> str:
    """Generate deterministic SHA-256 canonical fingerprint for finding deduplication."""
    normalized_url = normalize_asset_url(asset_url)
    raw_key = f"{workspace_id}|{rule_id.strip()}|{normalized_url}|{location_pointer.strip()}"
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
