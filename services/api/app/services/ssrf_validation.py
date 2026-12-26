"""Synchronous target URL & hostname SSRF validation before persistence."""

from __future__ import annotations

from typing import Optional
from urllib.parse import urlparse

from fastapi import HTTPException, status

from app.core.config import settings
from app.utils.canonicalization import canonicalize_host, canonicalize_url
from workers.base.egress_validator import SSRFError, validate_host, validate_url


def validate_target_url_ssrf(
    raw_url: str,
    domain_override: Optional[str] = None,
) -> tuple[str, str]:
    """Canonicalize and enforce SSRF policy synchronously before creating DB rows."""
    candidate = raw_url.strip()
    if "://" not in candidate:
        candidate = f"https://{candidate}"
    try:
        canonical = canonicalize_url(candidate)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    parsed = urlparse(canonical)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only http/https website URLs are supported",
        )

    resolve_external = settings.app_env.strip().lower() != "test"
    try:
        validate_url(canonical, resolve_external=resolve_external)
        canon_host = canonicalize_host(domain_override or parsed.hostname)
        if domain_override:
            validate_host(canon_host, resolve_external=resolve_external)
    except SSRFError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Target URL rejected by SSRF policy: {exc}",
        ) from exc

    return canonical, canon_host
