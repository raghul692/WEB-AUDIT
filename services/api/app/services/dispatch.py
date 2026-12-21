"""Non-blocking Celery scan task dispatch helper."""

from __future__ import annotations

import os
import socket
from urllib.parse import urlparse


def _is_broker_reachable(broker_url: str, timeout: float = 0.25) -> bool:
    parsed = urlparse(broker_url)
    host = parsed.hostname or "localhost"
    port = parsed.port or 6379
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def dispatch_scan_pipeline(scan_run_id: str) -> bool:
    """Dispatch scan_run_id to Celery if Redis broker is reachable."""
    broker_url = os.environ.get("CELERY_BROKER_URL", "redis://localhost:6379/0")
    if not _is_broker_reachable(broker_url):
        return False
    try:
        from services.orchestrator.app.tasks.scan_tasks import run_scan_pipeline
        run_scan_pipeline.apply_async(args=[scan_run_id], queue="orchestrator", retry=False)
        return True
    except Exception:
        return False
