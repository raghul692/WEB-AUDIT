"""FastAPI application entrypoint for Website Audit API."""

from __future__ import annotations

import logging
import socket
import uuid
from contextlib import asynccontextmanager
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.v1.router import router as v1_router
from app.core.config import settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, request_id_var
from app.core.telemetry import inc_counter, init_telemetry
from app.db.session import AsyncSessionLocal, dispose_engine

configure_logging(settings.log_level)
init_telemetry(settings.app_name, settings.otel_exporter_otlp_endpoint)
logger = logging.getLogger("website-audit.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Startup & graceful SIGTERM shutdown lifecycle."""
    logger.info("Starting %s API (env=%s)", settings.app_name, settings.app_env)
    yield
    logger.info("Shutting down %s API gracefully", settings.app_name)
    await dispose_engine()


app = FastAPI(
    title="Website Audit API",
    description="Evidence-driven, multi-tenant SaaS platform for website quality and security auditing",
    version="1.1.0",
    openapi_url="/api/v1/openapi.json",
    docs_url="/api/v1/docs" if settings.app_env != "production" else None,
    redoc_url="/api/v1/redoc" if settings.app_env != "production" else None,
    lifespan=lifespan,
)

register_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Request-ID",
        "X-Workspace-ID",
        "X-CSRF-Token",
        "X-API-Key",
        "X-MFA-Code",
        "Idempotency-Key",
        "If-Match",
    ],
    expose_headers=["X-Request-ID", "X-Report-SHA256", "Retry-After"],
)


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    """Attach correlation X-Request-ID and security response headers."""
    incoming = request.headers.get("X-Request-ID", "").strip()
    request_id = incoming[:100] if incoming else str(uuid.uuid4())
    request.state.request_id = request_id
    token = request_id_var.set(request_id)
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        inc_counter(f"http.{response.status_code // 100}xx")
        return response
    finally:
        request_id_var.reset(token)


def _check_redis_tcp() -> dict[str, Any]:
    parsed = urlparse(settings.redis_url)
    host = parsed.hostname or "localhost"
    port = parsed.port or 6379
    try:
        with socket.create_connection((host, port), timeout=1.0):
            return {"status": "ok"}
    except OSError as exc:
        return {"status": "error", "reason": type(exc).__name__}


async def _check_db() -> dict[str, Any]:
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        return {"status": "ok"}
    except Exception as exc:
        return {"status": "error", "reason": type(exc).__name__}


@app.get("/healthz", tags=["health"])
async def liveness_check():
    """Process liveness probe (does not claim dependency health)."""
    return {"status": "alive", "service": "website-audit-api"}


@app.get("/readyz", tags=["health"])
async def readiness_check():
    """Real dependency readiness check (DB + Redis); returns 503 if degraded."""
    db_status = await _check_db()
    redis_status = _check_redis_tcp()
    ready = db_status["status"] == "ok" and (
        redis_status["status"] == "ok" or not settings.distributed_engine_workers
    )
    payload = {
        "status": "ready" if ready else "degraded",
        "service": "website-audit-api",
        "checks": {
            "database": db_status,
            "redis": redis_status,
            "storage_provider": settings.storage_provider,
            "scan_deep_enabled": settings.scan_deep_enabled,
            "ai_enabled": settings.ai_enabled,
        },
    }
    return JSONResponse(status_code=200 if ready else 503, content=payload)


@app.get("/health", tags=["health"])
async def health_check():
    """Backward-compatible health alias delegating to live readiness check."""
    return await readiness_check()


app.include_router(v1_router, prefix="/api/v1")
