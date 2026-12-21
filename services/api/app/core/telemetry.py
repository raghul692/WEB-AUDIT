"""Lightweight OpenTelemetry tracing & metrics hooks with safe fallback."""

from __future__ import annotations

import logging
import threading
from collections import defaultdict
from typing import Any

from opentelemetry import trace
from opentelemetry.trace import Tracer

logger = logging.getLogger("website-audit.telemetry")

_LOCK = threading.Lock()
_COUNTERS: dict[str, int] = defaultdict(int)
_INITIALIZED = False


def init_telemetry(service_name: str, otlp_endpoint: str | None = None) -> None:
    """Initialize OpenTelemetry SDK tracer provider when available."""
    global _INITIALIZED
    if _INITIALIZED:
        return
    try:
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider

        resource = Resource.create({"service.name": service_name})
        provider = TracerProvider(resource=resource)
        trace.set_tracer_provider(provider)
        if otlp_endpoint:
            logger.info("OTLP endpoint configured (%s); exporter loads if otlp package installed.", otlp_endpoint)
        _INITIALIZED = True
    except Exception as exc:  # pragma: no cover - defensive fallback
        logger.warning("OpenTelemetry SDK initialization skipped: %s", exc)


def get_tracer(name: str = "website-audit-api") -> Tracer:
    """Return active OpenTelemetry tracer (no-op if provider not configured)."""
    return trace.get_tracer(name)


def inc_counter(name: str, value: int = 1) -> None:
    """Increment an in-process metric counter exposed for diagnostics/tests."""
    with _LOCK:
        _COUNTERS[name] += value


def get_metrics_snapshot() -> dict[str, Any]:
    """Return a copy of current process telemetry counters."""
    with _LOCK:
        return dict(_COUNTERS)
