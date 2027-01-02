"""Comprehensive tests for Light Paper Archival Frozen PDF Audit Dossier."""

from __future__ import annotations

import base64
import hashlib
import re
import uuid
import zlib
from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.models.engine_job import EngineJob
from app.models.finding import Finding
from app.models.governance import ReportBrandProfile
from app.models.occurrence import Occurrence
from app.models.project import Project
from app.models.scan_run import ScanAsset, ScanRun
from app.models.target import Target
from app.services.reporting import generate_frozen_pdf_report


def _extract_pdf_text_streams(pdf_bytes: bytes) -> str:
    """Decompress ASCII85+FlateDecode PDF page streams and decode PDF string literals using stdlib only."""
    chunks: list[str] = []
    for match in re.finditer(rb"stream\r?\n(.*?)endstream", pdf_bytes, re.DOTALL):
        raw = match.group(1).strip()
        decoded = ""
        try:
            decoded = zlib.decompress(base64.a85decode(raw, adobe=True)).decode("latin-1", errors="ignore")
        except Exception:
            try:
                decoded = zlib.decompress(raw).decode("latin-1", errors="ignore")
            except Exception:
                decoded = raw.decode("latin-1", errors="ignore")
        if "Tj" not in decoded and "TJ" not in decoded:
            continue
        for lit in re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", decoded):
            unescaped = (
                lit.replace(r"\(", "(")
                .replace(r"\)", ")")
                .replace(r"\\", "\\")
                .replace(r"\n", "\n")
                .replace(r"\r", "")
            )
            chunks.append(unescaped)
    return re.sub(r"\s+", " ", " ".join(chunks))


async def _register_workspace(client: AsyncClient, email: str, slug: str) -> tuple[dict[str, str], uuid.UUID]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "SecurePass123!",
            "workspace_name": f"WS {slug}",
            "workspace_slug": slug,
        },
    )
    assert reg.status_code in (200, 201)
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    me = (await client.get("/api/v1/auth/me", headers=headers)).json()
    return headers, uuid.UUID(me["workspace_id"])


@pytest.mark.asyncio
async def test_dossier_normal_scan_full_titles_cwv_and_integrity(client: AsyncClient, test_session_maker, monkeypatch):
    """Edge case (a): normal scan with 3 low/info findings (lakshysareedraping profile) + full CNT-004 title."""
    monkeypatch.setattr(settings, "app_env", "test")
    headers, ws_id = await _register_workspace(client, "dossier_norm@example.com", "dossier-norm")
    other_headers, _ = await _register_workspace(client, "dossier_other@example.com", "dossier-other")

    now = datetime.now(timezone.utc)
    async with test_session_maker() as db:
        proj = Project(id=uuid.uuid4(), workspace_id=ws_id, name="Boutique Store", slug="boutique")
        target = Target(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            domain="lakshysareedraping.vercel.app",
            url="https://lakshysareedraping.vercel.app/",
            canonical_host="lakshysareedraping.vercel.app",
        )
        sr = ScanRun(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            target_id=target.id,
            mode="public",
            state="completed",
            formula_version="1.0.0",
            risk_score=97.79,
            coverage_pct=98.18,
            scope_hash="a" * 64,
            profile_snapshot={"profile_name": "public-standard", "max_pages": 50, "max_depth": 3, "max_requests": 300},
            category_scores={
                "coverage_status": "measured",
                "completed_applicable": 54,
                "planned_applicable": 55,
                "categories": {
                    "security": {"score": 100.0, "status": "scored", "coverage_pct": 94.12, "completed_applicable": 16, "planned_applicable": 17},
                    "performance": {"score": 93.33, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 8, "planned_applicable": 8},
                    "reliability": {"score": 93.33, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 3, "planned_applicable": 3},
                    "frontend_ux": {"score": 98.98, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 13, "planned_applicable": 13},
                    "accessibility": {"score": 100.0, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 1, "planned_applicable": 1},
                    "seo": {"score": 100.0, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 10, "planned_applicable": 10},
                    "privacy": {"score": 100.0, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 3, "planned_applicable": 3},
                    "api": {"score": None, "status": "not_applicable", "coverage_pct": None, "completed_applicable": 0, "planned_applicable": 0},
                },
            },
        )
        db.add_all([proj, target, sr])
        await db.flush()

        for eng in ("crawler", "http_headers", "dns_tls", "axe", "lighthouse", "content_trust", "reliability"):
            db.add(
                EngineJob(
                    id=uuid.uuid4(),
                    workspace_id=ws_id,
                    scan_run_id=sr.id,
                    engine=eng,
                    engine_version="1.0.0",
                    state="completed",
                    started_at=now - timedelta(seconds=2),
                    completed_at=now,
                )
            )
        db.add(
            ScanAsset(
                id=uuid.uuid4(),
                workspace_id=ws_id,
                scan_run_id=sr.id,
                target_id=target.id,
                discovered_url="https://lakshysareedraping.vercel.app/",
                canonical_url="https://lakshysareedraping.vercel.app/",
                status_code=200,
                fetch_status="fetched",
            )
        )

        findings_spec = [
            (
                "lighthouse",
                "PERF-003",
                "performance",
                "low",
                "confirmed",
                "high",
                "Images missing explicit width and height attributes",
                "5 image(s) lack width/height attributes, increasing CLS risk.",
                "Set explicit width and height attributes or CSS aspect-ratio.",
                {"measurement_mode": "chromium_performance_observer", "ttfb_ms": 70.3, "fcp_ms": 1496, "lcp_ms": 1496, "cls": 0.0012, "tbt_ms": 88, "long_task_count": 4},
            ),
            (
                "reliability",
                "REL-003",
                "reliability",
                "low",
                "confirmed",
                "high",
                "Missing or soft-200 custom 404 error page",
                "Requesting a non-existent route returned HTTP 200 instead of 404.",
                "Return HTTP 404 status for unmatched routes.",
                {"custom_404_ok": False},
            ),
            (
                "content_trust",
                "CNT-004",
                "frontend_ux",
                "informational",
                "likely",
                "medium",
                "Missing Privacy Policy or Terms of Service navigation link",
                "Page does not expose clear links to both Privacy Policy and Terms of Service.",
                "Add accessible footer links to your Privacy Policy and Terms of Service.",
                {"has_privacy_link": False, "has_terms_link": False},
            ),
        ]
        for eng, rule_id, cat, sev, ver, conf, title, desc, rec, ev in findings_spec:
            f = Finding(
                id=uuid.uuid4(),
                workspace_id=ws_id,
                project_id=proj.id,
                latest_scan_run_id=sr.id,
                engine=eng,
                rule_id=rule_id,
                rule_version="1.0.0",
                category=cat,
                severity=sev,
                original_severity=sev,
                confidence=conf,
                verification=ver,
                status="new",
                title=title,
                description=desc,
                recommendation=rec,
                affected_asset="https://lakshysareedraping.vercel.app/",
                location_pointer="nav:legal_links" if rule_id == "CNT-004" else "html:root",
                coverage_completed=True,
                fingerprint=hashlib.sha256(f"{ws_id}-{rule_id}".encode()).hexdigest(),
            )
            db.add(f)
            await db.flush()
            db.add(
                Occurrence(
                    id=uuid.uuid4(),
                    workspace_id=ws_id,
                    finding_id=f.id,
                    scan_run_id=sr.id,
                    target_url="https://lakshysareedraping.vercel.app/",
                    location="nav:legal_links" if rule_id == "CNT-004" else "html:root",
                    evidence_summary=ev,
                    verification=ver,
                )
            )
        await db.commit()
        sr_id = str(sr.id)

    rep = await client.post(f"/api/v1/scans/{sr_id}/reports", headers=headers)
    assert rep.status_code == 201
    rep_id = rep.json()["id"]
    rep_sha = rep.json()["sha256"]

    dl = await client.get(f"/api/v1/reports/{rep_id}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")
    assert dl.headers.get("X-Report-SHA256") == rep_sha
    assert hashlib.sha256(dl.content).hexdigest() == rep_sha

    # Tenant RLS isolation: other workspace cannot download or inspect
    denied = await client.get(f"/api/v1/reports/{rep_id}/download", headers=other_headers)
    assert denied.status_code == 404

    extracted = _extract_pdf_text_streams(dl.content)
    assert "Missing Privacy Policy or Terms of Service navigation link" in extracted
    assert "97.79" in extracted
    assert "98.18%" in extracted
    assert "1496 ms" in extracted
    assert "Appendix A" in extracted
    assert "Appendix B" in extracted
    assert "Appendix C" in extracted
    assert "Appendix D" not in extracted
    assert "Page 2 of " in extracted


@pytest.mark.asyncio
async def test_dossier_heavy_scan_multipage_axe_and_secret_redaction(client: AsyncClient, test_session_maker, monkeypatch):
    """Edge case (b): 18+ findings + axe-core v4.14.1 + CWV + oversized evidence truncation + secret redaction."""
    monkeypatch.setattr(settings, "app_env", "test")
    headers, ws_id = await _register_workspace(client, "dossier_heavy@example.com", "dossier-heavy")

    now = datetime.now(timezone.utc)
    async with test_session_maker() as db:
        proj = Project(id=uuid.uuid4(), workspace_id=ws_id, name="Portfolio", slug="portfolio")
        target = Target(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            domain="raghulraja.is-a.dev",
            url="https://raghulraja.is-a.dev/",
            canonical_host="raghulraja.is-a.dev",
        )
        sr = ScanRun(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            target_id=target.id,
            mode="public",
            state="completed",
            risk_score=50.05,
            coverage_pct=98.28,
            scope_hash="b" * 64,
            category_scores={
                "coverage_status": "measured",
                "completed_applicable": 57,
                "planned_applicable": 58,
                "categories": {
                    "security": {"score": 18.0, "status": "scored", "coverage_pct": 94.12, "completed_applicable": 16, "planned_applicable": 17},
                    "accessibility": {"score": 0.0, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 6, "planned_applicable": 6},
                    "performance": {"score": 46.67, "status": "scored", "coverage_pct": 100.0, "completed_applicable": 8, "planned_applicable": 8},
                },
            },
        )
        db.add_all([proj, target, sr])
        await db.flush()

        for eng in ("crawler", "axe", "lighthouse", "http_headers", "browser"):
            db.add(
                EngineJob(
                    id=uuid.uuid4(),
                    workspace_id=ws_id,
                    scan_run_id=sr.id,
                    engine=eng,
                    engine_version="1.0.0",
                    state="completed",
                    started_at=now - timedelta(seconds=3),
                    completed_at=now,
                )
            )

        # Include secret strings & emojis & oversized evidence to verify zero leaks and zero LayoutError
        huge_nodes = [{"selector": f".card-{i}", "html": f"<div data-id='{i}'>item</div>"} for i in range(40)]
        items = [
            ("axe", "AXE-BUTTON-NAME", "accessibility", "critical", "Buttons must have discernible text (axe-core)", {
                "axe_core_version": "4.14.1",
                "passes_count": 26,
                "nodes_count": 1,
                "sample_nodes": huge_nodes,
            }),
            ("http_headers", "HDR-005", "security", "critical", "Missing Content-Security-Policy header", {
                "headers": {
                    "authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdef123456",
                    "cookie": "session=secret-cookie-value-999",
                    "dsn": "postgresql://admin:SuperSecretPass99@db.internal:5432/prod",
                    "stripe": "sk_" + "live_51AbCdEfGhIjKlMnOpQrStUvWx",
                    "google": "AIzaSyDummySecretKey1234567890123456789",
                    "aws": "AKIAIOSFODNN7EXAMPLE",
                }
            }),
            ("lighthouse", "PERF-008", "performance", "high", "Total Blocking Time exceeds 200 ms (817 ms)", {
                "measurement_mode": "chromium_performance_observer",
                "ttfb_ms": 98.6,
                "fcp_ms": 1820,
                "lcp_ms": 1820,
                "cls": 0.0005,
                "tbt_ms": 817,
                "long_task_count": 7,
            }),
        ]
        for idx in range(15):
            items.append((
                "axe" if idx % 2 == 0 else "http_headers",
                f"AXE-RULE-{idx:02d}" if idx % 2 == 0 else f"HDR-{idx:03d}",
                "accessibility" if idx % 2 == 0 else "security",
                "high" if idx < 5 else ("medium" if idx < 10 else "low"),
                f"Finding #{idx} with emoji 🚀 and arrow → check",
                {"passes_count": 26, "nodes_count": 2, "axe_core_version": "4.14.1", "detail": "x" * 120},
            ))

        for eng, rid, cat, sev, title, ev in items:
            f = Finding(
                id=uuid.uuid4(),
                workspace_id=ws_id,
                project_id=proj.id,
                latest_scan_run_id=sr.id,
                engine=eng,
                rule_id=rid,
                rule_version="1.0.0",
                category=cat,
                severity=sev,
                original_severity=sev,
                confidence="high",
                verification="confirmed",
                status="new",
                title=title,
                description="Observed issue in automated scan.",
                recommendation="Remediate according to OWASP / WCAG guidance.",
                affected_asset="https://raghulraja.is-a.dev/",
                location_pointer="dom:root",
                coverage_completed=True,
                fingerprint=hashlib.sha256(f"{ws_id}-{rid}-{title}".encode()).hexdigest(),
            )
            db.add(f)
            await db.flush()
            db.add(
                Occurrence(
                    id=uuid.uuid4(),
                    workspace_id=ws_id,
                    finding_id=f.id,
                    scan_run_id=sr.id,
                    target_url="https://raghulraja.is-a.dev/",
                    location="dom:root",
                    evidence_summary=ev,
                    verification="confirmed",
                )
            )
        await db.commit()
        sr_id = str(sr.id)

    rep = await client.post(f"/api/v1/scans/{sr_id}/reports", headers=headers)
    assert rep.status_code == 201
    dl = await client.get(f"/api/v1/reports/{rep.json()['id']}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")

    extracted = _extract_pdf_text_streams(dl.content)
    assert "axe-core v4.14.1" in extracted
    assert "truncated for PDF display" in extracted
    assert "SuperSecretPass99" not in extracted
    assert "secret-cookie-value-999" not in extracted
    assert ("sk_" + "live_51AbCdEfGhIjKlMnOpQrStUvWx") not in extracted
    assert "AIzaSyDummySecretKey" not in extracted
    assert "AKIAIOSFODNN7EXAMPLE" not in extracted
    assert "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" not in extracted
    assert "Page 5 of " in extracted or "Page 4 of " in extracted


@pytest.mark.asyncio
async def test_dossier_broken_tls_not_scored_scan(client: AsyncClient, test_session_maker, monkeypatch):
    """Edge case (c): broken-TLS / Not scored scan (expired.badssl.com profile) renders honestly without crash."""
    monkeypatch.setattr(settings, "app_env", "test")
    headers, ws_id = await _register_workspace(client, "dossier_tls@example.com", "dossier-tls")

    async with test_session_maker() as db:
        proj = Project(id=uuid.uuid4(), workspace_id=ws_id, name="TLS Test", slug="tls-test")
        target = Target(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            domain="expired.badssl.com",
            url="https://expired.badssl.com/",
            canonical_host="expired.badssl.com",
        )
        sr = ScanRun(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            target_id=target.id,
            mode="public",
            state="completed_with_warnings",
            risk_score=None,
            coverage_pct=16.67,
            scope_hash="c" * 64,
            category_scores={
                "coverage_status": "measured",
                "completed_applicable": 3,
                "planned_applicable": 18,
                "categories": {
                    "security": {"score": 59.0, "status": "scored", "coverage_pct": 50.0, "completed_applicable": 3, "planned_applicable": 6},
                    "performance": {"score": None, "status": "insufficient_evidence", "coverage_pct": 0.0, "completed_applicable": 0, "planned_applicable": 1},
                    "accessibility": {"score": None, "status": "insufficient_evidence", "coverage_pct": 0.0, "completed_applicable": 0, "planned_applicable": 1},
                },
            },
        )
        db.add_all([proj, target, sr])
        await db.flush()
        db.add_all([
            EngineJob(id=uuid.uuid4(), workspace_id=ws_id, scan_run_id=sr.id, engine="dns_tls", state="completed"),
            EngineJob(id=uuid.uuid4(), workspace_id=ws_id, scan_run_id=sr.id, engine="http_headers", state="failed", error="CERTIFICATE_VERIFY_FAILED"),
            EngineJob(id=uuid.uuid4(), workspace_id=ws_id, scan_run_id=sr.id, engine="browser", state="not_tested", error="ERR_CERT_DATE_INVALID"),
        ])
        f = Finding(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            latest_scan_run_id=sr.id,
            engine="dns_tls",
            rule_id="TLS-003",
            rule_version="1.0.0",
            category="security",
            severity="critical",
            original_severity="critical",
            confidence="high",
            verification="confirmed",
            status="new",
            title="TLS handshake or certificate validation failure",
            description="Peer certificate expired.",
            recommendation="Renew TLS certificate immediately.",
            affected_asset="https://expired.badssl.com/",
            location_pointer="tls:certificate",
            coverage_completed=True,
            fingerprint=hashlib.sha256(b"tls-003-badssl").hexdigest(),
        )
        db.add(f)
        await db.flush()
        db.add(
            Occurrence(
                id=uuid.uuid4(),
                workspace_id=ws_id,
                finding_id=f.id,
                scan_run_id=sr.id,
                target_url="https://expired.badssl.com/",
                location="tls:certificate",
                evidence_summary={"tls_error": "certificate has expired"},
                verification="confirmed",
            )
        )
        # Invalid light accent_hex must safely fall back without crashing
        db.add(
            ReportBrandProfile(
                id=uuid.uuid4(),
                workspace_id=ws_id,
                agency_name="Light Brand Co",
                accent_hex="#FFFFEE",
                footer_disclaimer="Custom advisory disclaimer.",
            )
        )
        await db.commit()
        sr_id = str(sr.id)

    rep = await client.post(f"/api/v1/scans/{sr_id}/reports", headers=headers)
    assert rep.status_code == 201
    dl = await client.get(f"/api/v1/reports/{rep.json()['id']}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")

    extracted = _extract_pdf_text_streams(dl.content)
    assert "Not scored" in extracted
    assert "16.67%" in extracted
    assert "Not tested" in extracted
    assert "TLS-003" in extracted
    assert "Light Brand Co" in extracted


def test_legacy_minimal_v1_snapshot_and_zero_findings_render_cleanly():
    """Verify backwards compatibility with legacy minimal v1 snapshots and 0-finding scans."""
    legacy_snapshot = {
        "scan_run_id": "11111111-2222-3333-4444-555555555555",
        "target_url": "https://legacy.example.com/",
        "mode": "public",
        "state": "completed",
        "formula_version": "1.0.0",
        "coverage_pct": 92.5,
        "risk_score": 88.0,
        "scope_hash": "legacy-hash-value",
        "brand_profile": {"agency_name": "LegacySec", "accent_hex": "not-a-hex"},
        "findings": [
            {
                "rule_id": "CNT-004",
                "severity": "informational",
                "verification": "likely",
                "confidence": "medium",
                "title": "Missing Privacy Policy or Terms of Service navigation link",
            }
        ],
    }
    pdf_bytes, sha = generate_frozen_pdf_report(legacy_snapshot)
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(sha) == 64
    extracted = _extract_pdf_text_streams(pdf_bytes)
    assert "Missing Privacy Policy or Terms of Service navigation link" in extracted

    zero_snapshot = {
        "scan_run_id": "22222222-3333-4444-5555-666666666666",
        "target_url": "https://clean.example.com/",
        "mode": "public",
        "state": "completed",
        "coverage_pct": 100.0,
        "risk_score": 100.0,
        "scope_hash": "clean-hash",
        "findings": [],
    }
    zero_pdf, zero_sha = generate_frozen_pdf_report(zero_snapshot)
    assert zero_pdf.startswith(b"%PDF-")
    assert len(zero_sha) == 64
    assert "No findings recorded by executed checks." in _extract_pdf_text_streams(zero_pdf)
