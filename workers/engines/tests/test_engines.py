"""Golden fixture and real execution tests for all 15 audit engines."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
import pytest

from workers.base.engine_adapter import EngineConfig, RawResult
from workers.engines import ENGINE_REGISTRY, get_engine, list_engines

FIXTURES_DIR = Path(__file__).parent / "fixtures"
ALLOWED_VERIFICATIONS = {
    "confirmed",
    "likely",
    "potential",
    "not_reproducible",
    "not_tested",
    "not_applicable",
}


def test_all_15_engines_registered():
    engines = list_engines()
    assert len(engines) >= 15
    assert "cloud_iac" in engines
    expected = {
        "http_headers", "browser", "lighthouse", "seo", "axe",
        "crawler", "dns_tls", "backend_runtime", "reliability",
        "privacy", "content_trust", "pwa", "compatibility",
        "zap_nuclei", "deep_audit", "cloud_iac",
    }
    assert set(engines) == expected


@pytest.mark.asyncio
@pytest.mark.parametrize("engine_name", sorted(ENGINE_REGISTRY.keys()))
async def test_golden_fixture_normalization(engine_name: str):
    fixture_path = FIXTURES_DIR / f"{engine_name}.json"
    assert fixture_path.exists(), f"Missing golden fixture: {fixture_path}"

    fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
    engine = get_engine(engine_name, EngineConfig(engine=engine_name))

    now = datetime.now(timezone.utc)
    raw = RawResult(
        engine=engine_name,
        target_url=fixture["target"],
        status=fixture["status"],
        data=fixture["data"],
        errors=[],
        started_at=now,
        completed_at=now,
        duration_seconds=0.1,
    )
    findings = await engine.normalize(raw)
    rule_ids = [f.rule_id for f in findings]
    for expected_id in fixture["expected_rule_ids"]:
        assert expected_id in rule_ids

    for finding in findings:
        assert finding.verification in ALLOWED_VERIFICATIONS
        assert finding.verification != "passed"


@pytest.mark.asyncio
async def test_deep_audit_not_tested_in_public_mode():
    engine = get_engine("deep_audit", EngineConfig(engine="deep_audit", mode="public"))
    plan = await engine.plan("https://example.com", [])
    raw = await engine.execute(plan)
    assert raw.status == "not_tested"
    findings = await engine.normalize(raw)
    assert findings[0].verification == "not_tested"
    assert findings[0].coverage_completed is False
