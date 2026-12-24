"""Double-submit CSRF protection for cookie-authenticated mutations."""

from __future__ import annotations

import hmac
import secrets

from fastapi import HTTPException, Request, Response, status

from app.core.config import settings

_MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def issue_csrf_cookie(response: Response) -> str:
    """Issue a JS-readable CSRF cookie paired with HttpOnly auth cookies."""
    token = secrets.token_urlsafe(24)
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_same_site,
        domain=settings.cookie_domain,
        path="/",
        max_age=settings.refresh_token_expire_days * 86400,
    )
    return token


def clear_csrf_cookie(response: Response) -> None:
    response.delete_cookie(key=settings.csrf_cookie_name, domain=settings.cookie_domain, path="/")


def verify_csrf_if_cookie_auth(request: Request) -> None:
    """Enforce matching wa_csrf cookie + X-CSRF-Token header on cookie-auth mutations.

    Requests authenticating via explicit Authorization Bearer or X-API-Key headers
    are immune to browser CSRF and bypass this check.
    """
    if not settings.csrf_enabled:
        return
    if request.method.upper() not in _MUTATING_METHODS:
        return
    if request.headers.get("Authorization") or request.headers.get("X-API-Key"):
        return
    if not request.cookies.get("access_token") and not request.cookies.get("refresh_token"):
        return

    cookie_val = request.cookies.get(settings.csrf_cookie_name, "")
    header_val = request.headers.get(settings.csrf_header_name, "")
    if not cookie_val or not header_val or not hmac.compare_digest(cookie_val, header_val):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "CSRF_VALIDATION_FAILED", "message": "Missing or invalid CSRF token"},
        )
