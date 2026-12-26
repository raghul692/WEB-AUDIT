"""Tests for distributed orchestrator engine dispatch step."""

from __future__ import annotations

import asyncio
from unittest.mock import MagicMock
from uuid import uuid4

from services.orchestrator.app.tasks import scan_tasks


def test_run_engine_step_distributed_nonblocking_get_and_budget(monkeypatch):
    """Ensure distributed _run_engine_step does not pass disable_sync_subtasks=True and forwards crawl bounds."""
    monkeypatch.setenv("DISTRIBUTED_ENGINE_WORKERS", "true")

    fake_res = MagicMock()
    fake_res.ready.return_value = True
    fake_res.id = "task-123"

    captured = {}

    def fake_get(*args, **kwargs):
        captured["get_kwargs"] = kwargs
        if kwargs.get("disable_sync_subtasks", True):
            raise RuntimeError("Never call result.get() within a task!")
        return {
            "status": "completed",
            "engine": "crawler",
            "findings_count": 0,
            "checks_count": 0,
            "raw": {
                "engine": "crawler",
                "target_url": "https://example.com/",
                "status": "completed",
                "data": {"assets": []},
                "errors": [],
                "started_at": "2026-12-24T00:00:00+00:00",
                "completed_at": "2026-12-24T00:00:01+00:00",
                "duration_seconds": 1.0,
                "checks": [],
            },
            "findings": [],
        }

    fake_res.get.side_effect = fake_get

    def fake_send_task(name, kwargs=None, queue=None):
        captured["send_kwargs"] = kwargs
        captured["queue"] = queue
        return fake_res

    monkeypatch.setattr(scan_tasks.celery_app, "send_task", fake_send_task)

    raw, findings = asyncio.run(
        scan_tasks._run_engine_step(
            uuid4(),
            "crawler",
            "https://example.com/",
            [],
            mode="public",
            max_pages=3,
            max_depth=1,
            max_requests=25,
        )
    )
    assert raw.status == "completed"
    assert findings == []
    assert captured["get_kwargs"].get("disable_sync_subtasks") is False
    assert captured["send_kwargs"]["max_pages"] == 3
    assert captured["send_kwargs"]["max_depth"] == 1
    assert captured["send_kwargs"]["max_requests"] == 25
