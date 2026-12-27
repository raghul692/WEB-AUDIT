"""End-to-End Full Scan Lifecycle Test against a Real Local Vulnerable Fixture Server."""

from __future__ import annotations

import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.dependencies import get_db
from app.db.base import Base
from app.main import app as fastapi_app
import app.models  # noqa: F401
from app.models.report import Report
from services.orchestrator.app.tasks.scan_tasks import execute_scan_pipeline


class _FixtureHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path in ("/sitemap.xml", "/__website_audit_nonexistent_probe_404", "/__audit_missing_route_check"):
            self.send_response(404)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<h1>Not Found</h1>")
            return

        if self.path == "/robots.txt":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"User-agent: *\nDisallow: /private\n")
            return

        if self.path == "/about":
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<html><body><h1>About</h1></body></html>")
            return

        # Intentionally vulnerable landing page:
        # - Exposed Server header with version
        # - Missing CSP, HSTS, X-Frame-Options, X-Content-Type-Options
        # - Missing <title> and missing alt attribute on <img>
        # - Lorem ipsum placeholder copy
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Server", "Apache/2.4.49")
        self.end_headers()
        html = (
            "<html><body>"
            "<h1>Welcome</h1>"
            "<img src='/logo.png'>"
            "<a href='/about'>About</a>"
            "<p>Lorem ipsum dolor sit amet.</p>"
            "</body></html>"
        )
        self.wfile.write(html.encode("utf-8"))

    def log_message(self, format: str, *args):
        return


@pytest.fixture
def fixture_server():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _FixtureHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{port}"
    server.shutdown()
    server.server_close()


@pytest.mark.asyncio
async def test_full_scan_lifecycle_end_to_end(fixture_server: str, tmp_path: Path, monkeypatch):
    db_path = tmp_path / "test_e2e_lifecycle.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path.as_posix()}", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async def _override():
        async with maker() as session:
            yield session

    fastapi_app.dependency_overrides[get_db] = _override
    import app.api.v1.projects as projects_api
    real_validate = projects_api.validate_target_url_ssrf

    def _test_only_local_fixture_ssrf(raw_url: str, domain_override=None):
        if raw_url.rstrip("/") == fixture_server.rstrip("/"):
            return fixture_server, "127.0.0.1"
        return real_validate(raw_url, domain_override)

    monkeypatch.setattr(projects_api, "validate_target_url_ssrf", _test_only_local_fixture_ssrf)
    port = int(fixture_server.rsplit(":", 1)[1])

    try:
        async with AsyncClient(transport=ASGITransport(app=fastapi_app), base_url="http://test") as client:
            # 1. Register & authenticate
            reg = await client.post(
                "/api/v1/auth/register",
                json={
                    "email": "e2e@example.com",
                    "password": "StrongPassword!123",
                    "workspace_name": "E2E Org",
                    "workspace_slug": "e2e-org",
                },
            )
            assert reg.status_code == 201
            headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

            # 2. Create Project & Target
            proj = await client.post("/api/v1/projects", json={"name": "E2E Project"}, headers=headers)
            assert proj.status_code == 201
            project_id = proj.json()["id"]

            tgt = await client.post(
                f"/api/v1/projects/{project_id}/targets",
                json={"url": fixture_server, "environment": "staging"},
                headers=headers,
            )
            assert tgt.status_code == 201
            target_id = tgt.json()["id"]

            # 3. Create Scan (202 Accepted + Idempotency-Key)
            scan_resp = await client.post(
                f"/api/v1/targets/{target_id}/scans",
                json={"mode": "public", "confirmation": {"authorized": True}},
                headers={**headers, "Idempotency-Key": "e2e-scan-1"},
            )
            assert scan_resp.status_code == 202
            scan_id = scan_resp.json()["id"]

            # 4. Run full Orchestrator -> Engines -> Sanitizer -> Normalizer -> Scoring -> PDF pipeline
            async with maker() as session:
                pipeline_result = await execute_scan_pipeline(
                    session,
                    UUID(scan_id),
                    engines_override=["crawler", "http_headers", "backend_runtime", "seo", "axe", "content_trust", "pwa"],
                    allowed_ports={port, 80, 443},
                    allow_local_hosts={"127.0.0.1"},
                )
            assert pipeline_result["status"] in ("completed", "completed_with_warnings")
            assert pipeline_result["findings_count"] > 0
            assert pipeline_result["coverage_pct"] is not None

            # 5. Verify Scan Status, Engines, Events, Findings, Evidence, PDF Download, AI Advisory & Retest
            status_resp = await client.get(f"/api/v1/scans/{scan_id}/status", headers=headers)
            assert status_resp.status_code == 200
            status_data = status_resp.json()
            assert status_data["formula_version"] == "1.0.0"
            assert status_data["coverage_pct"] > 0
            assert status_data["risk_score"] is not None

            findings_resp = await client.get(f"/api/v1/findings?scan_id={scan_id}", headers=headers)
            assert findings_resp.status_code == 200
            findings = findings_resp.json()["items"]
            rule_ids = {f["rule_id"] for f in findings}
            assert "HDR-005" in rule_ids  # Missing CSP
            assert "SEO-001" in rule_ids  # Missing <title>
            assert "A11Y-002" in rule_ids or "AXE-IMAGE-ALT" in rule_ids  # Missing img alt
            assert "BCK-001" in rule_ids  # Exposed Apache/2.4.49 Server header
            assert "CNT-001" in rule_ids  # Lorem ipsum
            assert all(f["verification"] != "passed" for f in findings)

            first_finding = findings[0]
            # 6. AI Advisory endpoint
            adv_resp = await client.post(
                "/api/v1/remediation/analyze",
                json={"finding_id": first_finding["id"]},
                headers=headers,
            )
            assert adv_resp.status_code == 200
            assert adv_resp.json()["advisory_only"] is True

            # 7. Request Retest endpoint
            retest_resp = await client.post(
                f"/api/v1/findings/{first_finding['id']}/retests",
                headers=headers,
            )
            assert retest_resp.status_code == 202
            assert retest_resp.json()["finding_status"] == "fixed_pending_verification"

            # 8. Frozen PDF Report Download
            async with maker() as session:
                rep_row = (await session.execute(select(Report).where(Report.scan_run_id == UUID(scan_id)))).scalar_one()
                report_id = str(rep_row.id)

            pdf_resp = await client.get(f"/api/v1/reports/{report_id}/download", headers=headers)
            assert pdf_resp.status_code == 200
            assert pdf_resp.headers["content-type"] == "application/pdf"
            assert pdf_resp.content.startswith(b"%PDF")
    finally:
        fastapi_app.dependency_overrides.clear()
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()
