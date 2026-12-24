"""Celery task dispatcher with separate public/deep queues, routing & Beat schedule."""

from __future__ import annotations

import os
from typing import Optional

from celery import Celery
from kombu import Queue

_IS_ENGINE_WORKER = os.environ.get("WORKER_ROLE", "").lower() == "engine"

try:
    from services.orchestrator.app.core import settings

    _INCLUDE_MODULES = (
        ["services.orchestrator.app.tasks.engine_tasks"]
        if _IS_ENGINE_WORKER
        else [
            "services.orchestrator.app.tasks.scan_tasks",
            "services.orchestrator.app.tasks.engine_tasks",
            "services.orchestrator.app.tasks.report_tasks",
            "services.orchestrator.app.tasks.maintenance_tasks",
        ]
    )
except ImportError:
    from app.core import settings  # type: ignore

    _INCLUDE_MODULES = (
        ["app.tasks.engine_tasks"]
        if _IS_ENGINE_WORKER
        else [
            "app.tasks.scan_tasks",
            "app.tasks.engine_tasks",
            "app.tasks.report_tasks",
            "app.tasks.maintenance_tasks",
        ]
    )

celery_app = Celery(
    "website-audit-orchestrator",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=_INCLUDE_MODULES,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    task_time_limit=900,
    worker_max_tasks_per_child=100,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    broker_connection_max_retries=5,
    broker_transport_options={"socket_connect_timeout": 2.0, "max_retries": 2},
    task_queues=(
        Queue("orchestrator"),
        Queue("engines_public"),
        Queue("engines_deep"),
        Queue("reports"),
        Queue("webhooks"),
        Queue("maintenance"),
        Queue("dlq"),
    ),
    task_routes={
        "app.tasks.scan_tasks.*": {"queue": "orchestrator"},
        "app.tasks.report_tasks.*": {"queue": "reports"},
        "app.tasks.maintenance_tasks.*": {"queue": "maintenance"},
    },
    beat_schedule={
        "reclaim-stale-leases-every-2m": {
            "task": "app.tasks.maintenance_tasks.reclaim_stale_leases",
            "schedule": 120.0,
        },
        "expire-accepted-risks-hourly": {
            "task": "app.tasks.maintenance_tasks.expire_accepted_risks",
            "schedule": 3600.0,
        },
        "evaluate-due-schedules-every-5m": {
            "task": "app.tasks.maintenance_tasks.dispatch_due_schedules",
            "schedule": 300.0,
        },
    },
)


def select_engine_queue(mode: str, engine_name: str) -> str:
    """Route deep/source/DB engines strictly to engines_deep queue pool."""
    if mode == "deep" or engine_name in ("deep_audit", "cloud_iac"):
        return "engines_deep"
    return "engines_public"


class CeleryDispatcher:
    """Celery task dispatcher supporting separated public/deep queues."""

    def __init__(self, app: Optional[Celery] = None):
        self.app = app or celery_app

    def dispatch_scan(self, scan_run_id: str, priority: int = 5) -> str:
        result = self.app.send_task(
            "app.tasks.scan_tasks.run_scan_pipeline",
            args=[scan_run_id],
            queue="orchestrator",
            priority=priority,
        )
        return str(result.id)

    def dispatch_engine(self, scan_run_id: str, engine: str, mode: str = "public", priority: int = 5) -> str:
        queue = select_engine_queue(mode, engine)
        result = self.app.send_task(
            "app.tasks.engine_tasks.run_engine",
            kwargs={"scan_run_id": scan_run_id, "engine": engine, "mode": mode},
            queue=queue,
            priority=priority,
        )
        return str(result.id)

    def cancel_task(self, task_id: str) -> None:
        self.app.control.revoke(task_id, terminate=True)

    def heartbeat(self) -> dict:
        inspect = self.app.control.inspect()
        return {
            "active_workers": inspect.active() or {},
            "registered_tasks": inspect.registered() or {},
            "stats": inspect.stats() or {},
        }
