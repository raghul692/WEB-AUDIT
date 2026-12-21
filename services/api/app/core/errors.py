"""Unified API error envelope and exception handlers (zero stack traces)."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import request_id_var

logger = logging.getLogger("website-audit.errors")

_STATUS_CODES: dict[int, str] = {
    400: "BAD_REQUEST",
    401: "AUTHENTICATION_REQUIRED",
    403: "PERMISSION_DENIED",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    410: "RESOURCE_GONE",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMITED",
    501: "NOT_IMPLEMENTED",
    503: "SERVICE_UNAVAILABLE",
}


def _current_request_id(request: Request) -> str:
    return (
        getattr(request.state, "request_id", None)
        or request_id_var.get()
        or str(uuid.uuid4())
    )


def build_error_body(
    code: str,
    message: str,
    request_id: str,
    field_errors: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Build stable Spec-compliant error envelope (keeping `detail` for client compat)."""
    body: dict[str, Any] = {
        "code": code,
        "message": message,
        "detail": message,
        "request_id": request_id,
    }
    if field_errors is not None:
        body["field_errors"] = field_errors
    return body


def register_exception_handlers(app: FastAPI) -> None:
    """Attach unified StarletteHTTPException, validation, and catch-all handlers."""

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        request_id = _current_request_id(request)
        default_code = _STATUS_CODES.get(exc.status_code, f"HTTP_{exc.status_code}")
        detail = exc.detail
        if isinstance(detail, dict):
            code = str(detail.get("code") or default_code)
            message = str(detail.get("message") or detail.get("detail") or default_code)
        else:
            code = default_code
            message = str(detail) if detail else default_code
        return JSONResponse(
            status_code=exc.status_code,
            content=build_error_body(code, message, request_id),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        request_id = _current_request_id(request)
        field_errors: list[dict[str, Any]] = []
        for err in exc.errors():
            loc = ".".join(str(part) for part in err.get("loc", ()) if part != "body")
            field_errors.append(
                {
                    "field": loc or "request",
                    "message": str(err.get("msg", "Invalid value")),
                    "type": str(err.get("type", "validation_error")),
                }
            )
        return JSONResponse(
            status_code=422,
            content=build_error_body(
                "VALIDATION_ERROR",
                "Request validation failed",
                request_id,
                field_errors=field_errors,
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = _current_request_id(request)
        logger.error(
            "Unhandled exception on %s %s: %s",
            request.method,
            request.url.path,
            type(exc).__name__,
            exc_info=True,
            extra={"request_id": request_id},
        )
        return JSONResponse(
            status_code=500,
            content=build_error_body("INTERNAL_ERROR", "Internal server error", request_id),
        )
