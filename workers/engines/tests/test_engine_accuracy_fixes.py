"""TDD regression tests for all real-world engine & egress-proxy accuracy fixes."""

from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from workers.base.engine_adapter import EngineConfig
from workers.engines.axe_engine import AxeEngine
from workers.engines.backend_runtime_engine import BackendRuntimeEngine
from workers.engines.browser_engine import is_benign_aborted_request
from workers.engines.content_trust_engine import ContentTrustEngine
from workers.engines.dns_tls_engine import DnsTlsEngine
from workers.engines.http_headers_engine import HttpHeadersEngine
from workers.engines.lighthouse_engine import LighthouseEngine
from workers.engines.privacy_engine import PrivacyEngine
from workers.engines.pwa_engine import PwaEngine
from workers.engines.reliability_engine import ReliabilityEngine
from workers.engines.seo_engine import SeoEngine
from workers.engines.zap_nuclei_engine import ZapNucleiEngine


def _mock_response(url: str, text: str = "", status_code: int = 200, headers: dict | None = None):
    req = httpx.Request("GET", url)
    return httpx.Response(status_code=status_code, headers=headers or {"content-type": "text/html"}, text=text, request=req)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "engine_cls,name",
    [
        (HttpHeadersEngine, "http_headers"),
        (BackendRuntimeEngine, "backend_runtime"),
        (LighthouseEngine, "lighthouse"),
        (SeoEngine, "seo"),
        (AxeEngine, "axe"),
        (ReliabilityEngine, "reliability"),
        (PrivacyEngine, "privacy"),
        (ContentTrustEngine, "content_trust"),
        (PwaEngine, "pwa"),
        (ZapNucleiEngine, "zap_nuclei"),
    ],
)
async def test_failed_fetch_emits_not_tested_check_state_never_failed(engine_cls, name):
    """Connectivity/TLS failures must emit CheckResult(state='not_tested') so scoring never treats them as 100% covered."""
    eng = engine_cls(EngineConfig(engine=name))
    plan = await eng.plan("https://expired.badssl.com/", [])
    with patch("workers.engines._helpers.SSRFSafeHttpClient") as mock_client_cls:
        client = AsyncMock()
        client.request.side_effect = httpx.ConnectError("SSL: CERTIFICATE_VERIFY_FAILED")
        mock_client_cls.return_value.__aenter__.return_value = client
        raw = await eng.execute(plan)
    assert raw.checks, f"{name} emitted no checks on failure"
    assert all(c.state == "not_tested" for c in raw.checks), f"{name} emitted non-not_tested check: {raw.checks}"


@pytest.mark.asyncio
async def test_dns_tls_doh_parent_caa_and_error_handling():
    """DoH must traverse parent labels for CAA (RFC 8659) and emit not_tested on resolver outage."""
    eng = DnsTlsEngine(EngineConfig(engine="dns_tls"))

    async def fake_doh(url: str, config, **kwargs):
        if "name=www.cloudflare.com&type=A" in url:
            return _mock_response(url, '{"Status":0,"Answer":[{"data":"104.16.123.96"}]}')
        if "name=www.cloudflare.com&type=AAAA" in url:
            return _mock_response(url, '{"Status":0}')
        if "name=www.cloudflare.com&type=CAA" in url:
            return _mock_response(url, '{"Status":0}')
        if "name=cloudflare.com&type=CAA" in url:
            return _mock_response(url, '{"Status":0,"Answer":[{"data":"0 issue \\"letsencrypt.org\\""}]}')
        return _mock_response(url, '{"Status":0}')

    with (
        patch("workers.engines.dns_tls_engine.safe_fetch", side_effect=fake_doh),
        patch("workers.engines.dns_tls_engine._inspect_tls", return_value={"protocol": "TLSv1.3", "days_remaining": 60}),
    ):
        plan = await eng.plan("https://www.cloudflare.com/", [])
        raw = await eng.execute(plan)

    checks = {c.rule_id: c.state for c in raw.checks}
    assert checks["DNS-001"] == "passed"
    assert checks["DNS-002"] == "passed"
    findings = await eng.normalize(raw)
    assert not any(f.rule_id == "DNS-002" for f in findings)

    # Now simulate DoH outage -> must be not_tested, NEVER DNS-002 FP
    with (
        patch("workers.engines.dns_tls_engine.safe_fetch", side_effect=httpx.ConnectError("DoH unreachable")),
        patch("workers.engines.dns_tls_engine._inspect_tls", return_value={"protocol": "TLSv1.3", "days_remaining": 60}),
    ):
        raw_err = await eng.execute(plan)
    checks_err = {c.rule_id: c.state for c in raw_err.checks}
    assert checks_err["DNS-001"] == "not_tested"
    assert checks_err["DNS-002"] == "not_tested"
    findings_err = await eng.normalize(raw_err)
    assert not any(f.rule_id == "DNS-002" for f in findings_err)


def test_benign_media_abort_filtered_while_real_dns_failure_kept():
    assert is_benign_aborted_request("https://github.githubassets.com/assets/hero.mp4", "net::ERR_ABORTED") is True
    assert is_benign_aborted_request("https://lakshysareedraping.vercel.app/hero.avif", "net::ERR_ABORTED") is True
    assert is_benign_aborted_request("https://brmafvpjvdgieelcgivi.supabase.co/rest/v1/visitor_analytics", "net::ERR_NAME_NOT_RESOLVED") is False
    assert is_benign_aborted_request("https://brmafvpjvdgieelcgivi.supabase.co/rest/v1/visitor_analytics", "net::ERR_TUNNEL_CONNECTION_FAILED") is False


@pytest.mark.asyncio
async def test_content_trust_copyright_range_uses_end_year():
    eng = ContentTrustEngine(EngineConfig(engine="content_trust"))
    html = '<html lang="en"><body><footer>Copyright &copy;2001-2026. <a href="/privacy">Privacy</a> <a href="/terms">Terms</a></footer></body></html>'
    with patch("workers.engines.content_trust_engine.safe_fetch", return_value=_mock_response("https://www.python.org/", html)):
        plan = await eng.plan("https://www.python.org/", [])
        raw = await eng.execute(plan)
    assert raw.data["stale_copyright_years"] == []
    findings = await eng.normalize(raw)
    assert not any(f.rule_id == "CNT-002" for f in findings)


@pytest.mark.asyncio
async def test_axe_engine_uses_hydrated_dom_and_ignores_hidden_or_lit_comments():
    hydrated_html = """
    <html lang="en"><body>
      <main>
        <h1>Hero</h1>
        <a aria-labelledby="lbl" href="https://github.com/orgs/mdn"></a>
        <a href="/de/"><!--lit-part-->Deutsch<!--/lit-part--></a>
        <a title="Home" href="/"></a>
        <select aria-hidden="true"><option>Hidden</option></select>
      </main>
    </body></html>
    """
    cfg = EngineConfig(engine="axe", integration_context={"hydrated_snapshot": {"rendered_html": hydrated_html}})
    eng = AxeEngine(cfg)
    plan = await eng.plan("https://example-spa.test/", [])
    with patch("workers.engines.axe_engine.safe_url_check", return_value=(True, None)):
        raw = await eng.execute(plan)
    assert raw.data["missing_main_landmark"] is False
    assert raw.data["empty_links"] == []
    assert raw.data["unlabelled_inputs"] == []


@pytest.mark.asyncio
async def test_pwa_and_privacy_use_hydrated_snapshot_for_sw_and_js_trackers():
    snapshot = {
        "rendered_html": '<html lang="en"><head><link rel="manifest" href="/manifest.json"></head><body><main><h1>App</h1></main></body></html>',
        "manifest_href": "/manifest.json",
        "service_worker_registrations": 1,
        "script_srcs": ["https://www.googletagmanager.com/gtag/js?id=G-123"],
        "network_hosts": ["www.googletagmanager.com"],
    }
    manifest_json = '{"name":"QRMaster","short_name":"QR","icons":[{"src":"/i.png"}],"start_url":"/","display":"standalone"}'
    pwa = PwaEngine(EngineConfig(engine="pwa", integration_context={"hydrated_snapshot": snapshot}))
    with (
        patch("workers.engines.pwa_engine.safe_url_check", return_value=(True, None)),
        patch("workers.engines.pwa_engine.safe_fetch", return_value=_mock_response("https://app.test/manifest.json", manifest_json)),
    ):
        raw_pwa = await pwa.execute(await pwa.plan("https://app.test/", []))
    assert raw_pwa.status == "completed"
    assert raw_pwa.data["service_worker_detected"] is True
    assert dict((c.rule_id, c.state) for c in raw_pwa.checks)["PWA-002"] == "passed"

    prv = PrivacyEngine(EngineConfig(engine="privacy", integration_context={"hydrated_snapshot": snapshot}))
    with (
        patch("workers.engines.privacy_engine.safe_url_check", return_value=(True, None)),
        patch("workers.engines.privacy_engine.safe_fetch", return_value=_mock_response("https://app.test/", snapshot["rendered_html"])),
    ):
        raw_prv = await prv.execute(await prv.plan("https://app.test/", []))
    assert "www.googletagmanager.com" in " ".join(raw_prv.data["third_party_trackers"])


@pytest.mark.asyncio
async def test_http_headers_uses_final_redirect_url_for_mixed_content():
    eng = HttpHeadersEngine(EngineConfig(engine="http_headers"))
    html = '<img src="http://insecure.example/a.png">'
    resp = _mock_response("https://example.com/", text=html)
    with patch("workers.engines.http_headers_engine.safe_fetch", return_value=resp):
        raw = await eng.execute(await eng.plan("http://example.com/", []))
    assert raw.data["mixed_content_urls"] == ["http://insecure.example/a.png"]


@pytest.mark.asyncio
async def test_reliability_distinguishes_waf_403_429_from_broken_404():
    eng = ReliabilityEngine(EngineConfig(engine="reliability"))
    root_html = '<a href="/ok">OK</a><a href="/waf">WAF</a><a href="/missing">Missing</a>'

    async def fake_fetch(url: str, config, **kwargs):
        if url.endswith("/waf"):
            return _mock_response(url, "Blocked", status_code=403)
        if url.endswith("/missing") or "__audit_missing_route_check" in url:
            return _mock_response(url, "Not found", status_code=404)
        return _mock_response(url, root_html, status_code=200)

    with patch("workers.engines.reliability_engine.safe_fetch", side_effect=fake_fetch):
        raw = await eng.execute(await eng.plan("https://www.cloudflare.com/", []))
    assert any(b["url"].endswith("/missing") for b in raw.data["broken_links"])
    assert not any(b["url"].endswith("/waf") for b in raw.data["broken_links"])
    assert any(b["url"].endswith("/waf") for b in raw.data["blocked_links"])


def test_egress_proxy_does_not_inject_basehttp_server_header():
    import importlib.util
    from pathlib import Path

    proxy_path = Path(__file__).resolve().parents[3] / "infra" / "egress-proxy" / "proxy.py"
    spec = importlib.util.spec_from_file_location("egress_proxy_mod", proxy_path)
    assert spec and spec.loader
    egress_proxy_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(egress_proxy_mod)

    handler = egress_proxy_mod.EgressProxyHandler.__new__(egress_proxy_mod.EgressProxyHandler)
    assert handler.version_string() == ""
    buf = BytesIO()
    handler.wfile = buf
    handler.request_version = "HTTP/1.1"
    handler.requestline = "GET / HTTP/1.1"
    handler.client_address = ("127.0.0.1", 12345)
    handler._headers_buffer = []
    handler.send_response(200)
    handler.send_header("Server", "cloudflare")
    handler.end_headers()
    raw_headers = buf.getvalue().decode("latin-1")
    assert "BaseHTTP" not in raw_headers
    assert "Python/" not in raw_headers
    assert "Server: cloudflare" in raw_headers


@pytest.mark.asyncio
async def test_dns_tls_transient_timeout_retries_and_marks_not_tested():
    """Transient connect timeouts retry once and classify as not_tested, never TLS-003 Critical Confirmed."""
    import ssl

    eng = DnsTlsEngine(EngineConfig(engine="dns_tls"))
    plan = await eng.plan("https://developer.mozilla.org/en-US/", [])

    async def ok_doh(url: str, config, **kwargs):
        return _mock_response(url, '{"Status":0,"Answer":[{"data":"34.117.0.1"}]}')

    # Case 1: transient timeout on 1st attempt, succeeds on retry
    calls = {"n": 0}

    def flaky_tls(host: str, port: int):
        calls["n"] += 1
        if calls["n"] == 1:
            raise TimeoutError("timed out")
        return {"protocol": "TLSv1.3", "days_remaining": 90}

    with (
        patch("workers.engines.dns_tls_engine.safe_fetch", side_effect=ok_doh),
        patch("workers.engines.dns_tls_engine._inspect_tls", side_effect=flaky_tls),
    ):
        raw_ok = await eng.execute(plan)
    assert calls["n"] == 2
    assert dict((c.rule_id, c.state) for c in raw_ok.checks)["TLS-001"] == "passed"

    # Case 2: persistent timeout after retry -> not_tested (NO TLS-003 Critical)
    with (
        patch("workers.engines.dns_tls_engine.safe_fetch", side_effect=ok_doh),
        patch("workers.engines.dns_tls_engine._inspect_tls", side_effect=TimeoutError("timed out")),
    ):
        raw_to = await eng.execute(plan)
    checks_to = {c.rule_id: c.state for c in raw_to.checks}
    assert checks_to["TLS-003"] == "not_tested"
    findings_to = await eng.normalize(raw_to)
    assert not any(f.rule_id == "TLS-003" for f in findings_to)
    assert any(f.rule_id == "TLS-000" and f.verification == "not_tested" for f in findings_to)

    # Case 3: real SSLCertVerificationError -> TLS-003 Critical Confirmed (no retry)
    cert_calls = {"n": 0}

    def bad_cert(host: str, port: int):
        cert_calls["n"] += 1
        raise ssl.SSLCertVerificationError("certificate has expired")

    with (
        patch("workers.engines.dns_tls_engine.safe_fetch", side_effect=ok_doh),
        patch("workers.engines.dns_tls_engine._inspect_tls", side_effect=bad_cert),
    ):
        raw_bad = await eng.execute(plan)
    assert cert_calls["n"] == 1
    assert dict((c.rule_id, c.state) for c in raw_bad.checks)["TLS-003"] == "failed"
    findings_bad = await eng.normalize(raw_bad)
    assert any(
        f.rule_id == "TLS-003" and f.severity == "critical" and f.verification == "confirmed"
        for f in findings_bad
    )


@pytest.mark.asyncio
async def test_content_trust_recognizes_legal_footer_links():
    """python.org exposes 'Legal' and 'Privacy Notice' and must not trigger CNT-004."""
    eng = ContentTrustEngine(EngineConfig(engine="content_trust"))
    html = (
        '<html lang="en"><body><footer>'
        '<a href="https://policies.python.org/python.org/privacy-notice/">Privacy Notice</a>'
        '<a href="https://www.python.org/about/legal/">Legal</a>'
        "</footer></body></html>"
    )
    with patch("workers.engines.content_trust_engine.safe_fetch", return_value=_mock_response("https://www.python.org/", html)):
        raw = await eng.execute(await eng.plan("https://www.python.org/", []))
    assert raw.data["has_privacy_link"] is True
    assert raw.data["has_terms_link"] is True
    findings = await eng.normalize(raw)
    assert not any(f.rule_id == "CNT-004" for f in findings)
