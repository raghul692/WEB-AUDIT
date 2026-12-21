"""URL Canonicalization & deterministic Scope Rule Evaluator (exclusions always win)."""

from __future__ import annotations

from typing import Iterable, Mapping, Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

DEFAULT_PORTS = {"http": 80, "https": 443}


def canonicalize_host(host: str) -> str:
    """Canonicalize a hostname (IDNA punycode, lowercase, strip trailing dot)."""
    cleaned = host.strip().lower().rstrip(".")
    if not cleaned:
        return ""
    try:
        return cleaned.encode("idna").decode("ascii").lower()
    except UnicodeError:
        return cleaned


def normalize_domain(domain: str) -> str:
    return canonicalize_host(domain)


def canonicalize_url(url: str, strip_fragment: bool = True, sort_query: bool = True) -> str:
    """Canonicalize a URL and reject embedded credentials or malformed syntax."""
    raw = url.strip()
    if any(ch.isspace() for ch in raw):
        raise ValueError(f"Malformed URL containing whitespace: {url}")
    parsed = urlparse(raw)
    if not parsed.scheme or not parsed.hostname:
        raise ValueError(f"Invalid URL: {url}")
    if parsed.username or parsed.password:
        raise ValueError("Embedded credentials in URL are prohibited")

    scheme = parsed.scheme.lower()
    host = canonicalize_host(parsed.hostname)
    port = parsed.port if parsed.port is not None else DEFAULT_PORTS.get(scheme)
    host_part = f"[{host}]" if ":" in host else host
    netloc = host_part if port == DEFAULT_PORTS.get(scheme) else f"{host_part}:{port}"

    path = parsed.path or "/"
    if parsed.query and sort_query:
        params = parse_qsl(parsed.query, keep_blank_values=True)
        params.sort(key=lambda x: (x[0], x[1]))
        query = urlencode(params)
    else:
        query = parsed.query or ""

    fragment = "" if strip_fragment else parsed.fragment
    return urlunparse((scheme, netloc, path, "", query, fragment))


def is_same_origin(url1: str, url2: str) -> bool:
    """Check if two URLs share the same origin (scheme + host + port)."""
    try:
        p1 = urlparse(canonicalize_url(url1, strip_fragment=True, sort_query=False))
        p2 = urlparse(canonicalize_url(url2, strip_fragment=True, sort_query=False))
    except ValueError:
        return False

    return (
        p1.scheme == p2.scheme
        and p1.hostname == p2.hostname
        and (p1.port or DEFAULT_PORTS.get(p1.scheme)) == (p2.port or DEFAULT_PORTS.get(p2.scheme))
    )


def _match_wildcard_domain(host: str, path: str, pattern: str) -> bool:
    """Match a wildcard subdomain pattern like *.example.com (exact subdomain boundary)."""
    rest = pattern[2:]
    domain_part, sep, path_part = rest.partition("/")
    domain_norm = canonicalize_host(domain_part)
    if not domain_norm:
        return False
    if host != domain_norm and not host.endswith("." + domain_norm):
        return False
    if sep and path_part:
        target_prefix = "/" + path_part.rstrip("*")
        return path.startswith(target_prefix)
    return True


def _matches_single_pattern(host: str, path: str, raw_pattern: str) -> bool:
    pattern = raw_pattern.strip()
    if not pattern:
        return False
    if pattern.startswith("*."):
        return _match_wildcard_domain(host, path, pattern)
    if pattern.startswith("/"):
        prefix = pattern[:-1] if pattern.endswith("*") else pattern
        return path.startswith(prefix)
    if pattern.endswith("*") and "/" not in pattern:
        # Strict hostname prefix match only (never accidentally matches URL paths!)
        return host.startswith(canonicalize_host(pattern[:-1]))

    pattern_parsed = urlparse(pattern if "://" in pattern else f"https://{pattern}")
    pattern_host = canonicalize_host(pattern_parsed.hostname or "")
    pattern_path = pattern_parsed.path or "/"
    if not pattern_host or host != pattern_host:
        return False
    if pattern_path == "/":
        return True
    prefix = pattern_path[:-1] if pattern_path.endswith("*") else pattern_path
    return path.startswith(prefix)


def is_within_scope(url: str, scope_patterns: list[str]) -> bool:
    """Check if a URL matches any scope pattern."""
    try:
        parsed = urlparse(canonicalize_url(url))
    except ValueError:
        return False
    host = parsed.hostname or ""
    path = parsed.path or "/"
    return any(_matches_single_pattern(host, path, p) for p in scope_patterns)


def evaluate_scope(url: str, rules: Iterable[Mapping[str, Any]]) -> bool:
    """Evaluate structured scope rules where exclusions ALWAYS win over inclusions."""
    includes: list[str] = []
    excludes: list[str] = []
    for r in rules:
        pat = str(r.get("pattern", "")).strip()
        if not pat:
            continue
        if r.get("is_include", True):
            includes.append(pat)
        else:
            excludes.append(pat)

    if excludes and is_within_scope(url, excludes):
        return False
    if not includes:
        return True
    return is_within_scope(url, includes)


def strip_default_port(url: str) -> str:
    try:
        return canonicalize_url(url, strip_fragment=False, sort_query=False)
    except ValueError:
        return url


def add_trailing_slash(url: str) -> str:
    try:
        parsed = urlparse(canonicalize_url(url, strip_fragment=False, sort_query=False))
        path = parsed.path
        if path and not path.endswith("/") and "." not in path.split("/")[-1]:
            path = path + "/"
        return urlunparse((parsed.scheme, parsed.netloc, path, parsed.params, parsed.query, parsed.fragment))
    except ValueError:
        return url


def remove_trailing_slash(url: str) -> str:
    try:
        parsed = urlparse(canonicalize_url(url, strip_fragment=False, sort_query=False))
        path = parsed.path
        if len(path) > 1 and path.endswith("/"):
            path = path.rstrip("/")
        return urlunparse((parsed.scheme, parsed.netloc, path, parsed.params, parsed.query, parsed.fragment))
    except ValueError:
        return url
