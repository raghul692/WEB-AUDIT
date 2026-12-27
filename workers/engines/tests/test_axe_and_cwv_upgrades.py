"""Unit tests for offline axe-core mapping, Chromium Lab CWV telemetry, and honest engine labels."""

from __future__ import annotations

from unittest.mock import patch

import httpx
import pytest

from workers.base.engine_adapter import EngineConfig
from workers.engines._snapshot import get_axe_script_path
from workers.engines.axe_engine import AxeEngine
from workers.engines.catalog import ENGINE_CATALOG
from workers.engines.lighthouse_engine import LighthouseEngine
from workers.engines.zap_nuclei_engine import ZapNucleiEngine


@pytest.mark.asyncio
async def test_axe_engine_maps_real_axe_core_violations_and_eliminates_unbundled_disclaimer():
    snapshot = {
        "rendered_html": "<html lang='en'><body><main><button></button></main></body></html>",
        "axe_results": {
            "axe_version": "4.14.1",
            "passes_count": 28,
            "incomplete_count": 1,
            "violations": [
                {
                    "id": "color-contrast",
                    "impact": "serious",
                    "help": "Elements must meet minimum color contrast ratio thresholds",
                    "description": "Ensure contrast between foreground and background colors meets WCAG 2 AA.",
                    "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/color-contrast",
                    "tags": ["wcag2aa", "wcag143"],
                    "nodes_count": 2,
                    "nodes": [
                        {
                            "target": ["main > p.muted"],
                            "html": "<p class=\"muted\">Low contrast</p>",
                            "failureSummary": "Fix any of the following: Element has insufficient color contrast of 2.8",
                        }
                    ],
                },
                {
                    "id": "button-name",
                    "impact": "critical",
                    "help": "Buttons must have discernible text",
                    "description": "Ensure buttons have discernible text.",
                    "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/button-name",
                    "tags": ["wcag2a", "wcag412"],
                    "nodes_count": 1,
                    "nodes": [{"target": ["main > button"], "html": "<button></button>", "failureSummary": "Element has no inner text"}],
                },
            ],
        },
    }
    eng = AxeEngine(EngineConfig(engine="axe", integration_context={"hydrated_snapshot": snapshot}))
    plan = await eng.plan("https://example-spa.test/", [])
    with patch("workers.engines.axe_engine.safe_url_check", return_value=(True, None)):
        raw = await eng.execute(plan)

    assert raw.status == "completed"
    assert raw.data["execution_mode"] == "axe_core_playwright"
    assert raw.data["axe_core_version"] == "4.14.1"
    assert "full axe-core runtime not bundled" not in raw.data["automated_disclaimer"]

    findings = await eng.normalize(raw)
    assert len(findings) == 2
    by_rule = {f.rule_id: f for f in findings}
    assert by_rule["AXE-COLOR-CONTRAST"].severity == "high"
    assert by_rule["AXE-COLOR-CONTRAST"].location_pointer == "axe:color-contrast:main > p.muted"
    assert by_rule["AXE-COLOR-CONTRAST"].evidence["axe_core_version"] == "4.14.1"
    assert by_rule["AXE-BUTTON-NAME"].severity == "critical"


@pytest.mark.asyncio
async def test_axe_engine_zero_violations_emits_passed_check():
    snapshot = {
        "rendered_html": "<html lang='en'><body><main><h1>OK</h1></main></body></html>",
        "axe_results": {"axe_version": "4.14.1", "passes_count": 32, "incomplete_count": 0, "violations": []},
    }
    eng = AxeEngine(EngineConfig(engine="axe", integration_context={"hydrated_snapshot": snapshot}))
    with patch("workers.engines.axe_engine.safe_url_check", return_value=(True, None)):
        raw = await eng.execute(await eng.plan("https://clean.test/", []))
    assert {c.rule_id: c.state for c in raw.checks} == {"A11Y-001": "passed"}
    assert await eng.normalize(raw) == []


@pytest.mark.asyncio
async def test_lighthouse_engine_chromium_cwv_thresholds_and_telemetry_summary():
    # Case 1: Breached LCP, CLS, FCP, TBT, TTFB
    breach_snap = {
        "rendered_html": "<html lang='en'><head><script src='/block.js'></script></head><body><img src='/hero.png'></body></html>",
        "cache_control": "",
        "html_bytes": 12345,
        "performance_metrics": {
            "measurement_mode": "chromium_performance_observer",
            "ttfb_ms": 2150.0,
            "fcp_ms": 2400.0,
            "lcp_ms": 4200.0,
            "lcp_element": "img#hero",
            "cls": 0.28,
            "tbt_ms": 650.0,
            "long_task_count": 4,
            "dom_content_loaded_ms": 2600.0,
            "load_event_ms": 4300.0,
        },
    }
    eng = LighthouseEngine(EngineConfig(engine="lighthouse", integration_context={"hydrated_snapshot": breach_snap}))
    with patch("workers.engines.lighthouse_engine.safe_url_check", return_value=(True, None)):
        raw = await eng.execute(await eng.plan("https://slow.test/", []))

    assert raw.data["measurement_mode"] == "chromium_performance_observer"
    assert "PerformanceObserver" in raw.data["measurement_label"]
    checks = {c.rule_id: c.state for c in raw.checks}
    assert checks["PERF-001"] == "failed"
    assert checks["PERF-005"] == "failed"
    assert checks["PERF-006"] == "failed"
    assert checks["PERF-007"] == "failed"
    assert checks["PERF-008"] == "failed"
    assert "PERF-CWV" not in checks

    findings = await eng.normalize(raw)
    rule_ids = {f.rule_id for f in findings}
    assert {"PERF-001", "PERF-002", "PERF-003", "PERF-004", "PERF-005", "PERF-006", "PERF-007", "PERF-008"} <= rule_ids
    lcp_finding = next(f for f in findings if f.rule_id == "PERF-005")
    assert lcp_finding.severity == "high"
    assert lcp_finding.evidence["lcp_ms"] == 4200.0
    assert lcp_finding.evidence["fcp_ms"] == 2400.0
    assert lcp_finding.evidence["cls"] == 0.28
    assert lcp_finding.evidence["ttfb_ms"] == 2150.0
    assert lcp_finding.evidence["tbt_ms"] == 650.0

    # Case 2: All thresholds pass -> emits PERF-009 informational CWV summary so evidence ledger has numeric metrics
    fast_snap = {
        "rendered_html": "<html lang='en'><body><main><h1>Fast</h1></main></body></html>",
        "cache_control": "public, max-age=3600",
        "html_bytes": 1024,
        "performance_metrics": {
            "measurement_mode": "chromium_performance_observer",
            "ttfb_ms": 42.0,
            "fcp_ms": 180.0,
            "lcp_ms": 210.0,
            "lcp_element": "h1",
            "cls": 0.0,
            "tbt_ms": 0.0,
            "long_task_count": 0,
        },
    }
    fast_eng = LighthouseEngine(EngineConfig(engine="lighthouse", integration_context={"hydrated_snapshot": fast_snap}))
    with patch("workers.engines.lighthouse_engine.safe_url_check", return_value=(True, None)):
        fast_raw = await fast_eng.execute(await fast_eng.plan("https://fast.test/", []))
    fast_findings = await fast_eng.normalize(fast_raw)
    assert len(fast_findings) == 1
    assert fast_findings[0].rule_id == "PERF-009"
    assert fast_findings[0].severity == "informational"
    assert fast_findings[0].evidence["lcp_ms"] == 210.0
    assert fast_findings[0].evidence["ttfb_ms"] == 42.0


def test_honest_engine_catalog_labels_and_offline_axe_present():
    by_name = {entry["name"]: entry["label"] for entry in ENGINE_CATALOG}
    assert "PerformanceObserver" in by_name["lighthouse"]
    assert "offline axe-core" in by_name["axe"]
    assert "Passive" in by_name["zap_nuclei"]
    assert get_axe_script_path() is not None


@pytest.mark.asyncio
async def test_zap_nuclei_reports_passive_signatures_and_honest_not_tested_when_binary_absent():
    req = httpx.Request("GET", "https://example.com/")
    mock_resp = httpx.Response(
        status_code=200,
        headers={"content-type": "text/html"},
        text="<html><body>OK</body></html>",
        request=req,
    )

    eng = ZapNucleiEngine(EngineConfig(engine="zap_nuclei"))
    with (
        patch("workers.engines.zap_nuclei_engine.safe_url_check", return_value=(True, None)),
        patch("workers.engines.zap_nuclei_engine.safe_fetch", return_value=mock_resp),
        patch("workers.engines.zap_nuclei_engine.shutil.which", return_value=None),
    ):
        raw = await eng.execute(await eng.plan("https://example.com/", []))

    assert raw.data["execution_mode"] == "passive_signatures_only"
    assert raw.data["nuclei_ran"] is False
    checks = {c.rule_id: c.state for c in raw.checks}
    assert checks["SEC-ZN-001"] == "passed"
    assert checks["SEC-ZN-NUCLEI"] == "not_tested"
