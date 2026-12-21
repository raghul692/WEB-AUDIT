"""Shared low-complexity helpers for all 15 audit engines."""

from __future__ import annotations

from datetime import datetime, timezone
import os
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse, urlunparse
import httpx

from workers.base.egress_validator import SSRFSafeHttpClient, SSRFError, validate_url
from workers.base.engine_adapter import CheckResult, EngineConfig, Finding, Plan, RawResult
from workers.base.sanitizer import EvidenceSanitizer


_SANITIZER = EvidenceSanitizer(strict_mode=True)


def safe_url_check(url: str, config: EngineConfig) -> Tuple[bool, Optional[str]]:
    """Validate URL using engine config (allowing local fixture hosts only if configured)."""
    parsed = urlparse(url.strip())
    if config.allow_local_hosts and parsed.hostname and parsed.hostname.lower() in config.allow_local_hosts:
        if parsed.scheme not in ("http", "https"):
            return False, f"Invalid scheme: {parsed.scheme}"
        return True, None
    resolve_external = not bool(os.environ.get("EGRESS_PROXY_URL", "").strip())
    try:
        validate_url(url, allowed_ports=config.allowed_ports, resolve_external=resolve_external)
        return True, None
    except SSRFError as exc:
        return False, str(exc)


def build_origin(url: str) -> str:
    """Return scheme://netloc origin for a URL."""
    parsed = urlparse(url)
    return urlunparse((parsed.scheme.lower(), parsed.netloc.lower(), "", "", "", ""))


def matches_scope(url: str, scope_patterns: List[str]) -> bool:
    """Evaluate include/exclude scope patterns where exclusions ('!' prefix) always win."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    path = parsed.path or "/"

    excludes = [p[1:].strip() for p in scope_patterns if p.strip().startswith("!")]
    includes = [p.strip() for p in scope_patterns if p.strip() and not p.strip().startswith("!")]

    for exc in excludes:
        if _match_pattern(host, path, exc):
            return False

    if not includes:
        return True

    return any(_match_pattern(host, path, inc) for inc in includes)


def _match_pattern(host: str, path: str, pattern: str) -> bool:
    if pattern.startswith("*."):
        suffix = pattern[2:].split("/", 1)[0].lower()
        return host == suffix or host.endswith("." + suffix)
    if pattern.startswith("/"):
        return path.startswith(pattern.rstrip("*"))
    p_parsed = urlparse(pattern if "://" in pattern else f"https://{pattern}")
    p_host = (p_parsed.hostname or "").lower()
    p_path = p_parsed.path or "/"
    return host == p_host and (p_path == "/" or path.startswith(p_path))


async def safe_fetch(
    url: str,
    config: EngineConfig,
    method: str = "GET",
    headers: Optional[Dict[str, str]] = None,
) -> httpx.Response:
    """Execute an SSRF-safe HTTP request with engine configuration."""
    async with SSRFSafeHttpClient(
        max_redirects=config.max_redirects,
        allowed_ports=config.allowed_ports,
        allow_local_hosts=config.allow_local_hosts,
    ) as client:
        return await client.request(method, url, headers=headers or config.custom_headers)


def redact_evidence(data: Any) -> Dict[str, Any]:
    """Sanitize evidence dictionary before attaching to findings."""
    if isinstance(data, dict):
        return _SANITIZER.redact_json(data)
    return {"summary": _SANITIZER.sanitize_for_llm(data)}


def build_raw_result(
    engine: str,
    target_url: str,
    status: str,
    data: Any,
    errors: List[str],
    started_at: datetime,
    checks: Optional[List[CheckResult]] = None,
    engine_version: str = "1.0.0",
) -> RawResult:
    """Construct a standardized RawResult with duration calculation."""
    completed_at = datetime.now(timezone.utc)
    return RawResult(
        engine=engine,
        target_url=target_url,
        status=status,
        data=data,
        errors=errors,
        started_at=started_at,
        completed_at=completed_at,
        duration_seconds=max(0.0, (completed_at - started_at).total_seconds()),
        engine_version=engine_version,
        checks=checks or [],
    )


def not_tested_finding(
    engine: str,
    rule_id: str,
    category: str,
    target_url: str,
    reason: str,
    evidence: Optional[Dict[str, Any]] = None,
) -> Finding:
    """Construct an explicit not_tested finding (never represented as passed)."""
    return Finding(
        engine=engine,
        rule_id=rule_id,
        rule_version="1.0.0",
        severity="informational",
        confidence="low",
        verification="not_tested",
        title=f"{engine} check could not be completed",
        description=reason,
        recommendation="Verify target connectivity, authorization, and worker tooling, then rerun.",
        target_url=target_url,
        evidence=redact_evidence(evidence or {"reason": reason}),
        coverage_completed=False,
        category=category,
        affected_asset=target_url,
        location_pointer=rule_id,
        confidence_rationale="Check did not complete execution.",
    )
