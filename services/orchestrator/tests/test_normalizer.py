"""Unit tests for canonical finding fingerprinting."""

try:
    from services.orchestrator.app.normalizer import compute_finding_fingerprint, normalize_asset_url
except ImportError:
    from app.normalizer import compute_finding_fingerprint, normalize_asset_url  # type: ignore


def test_fingerprint_deterministic_across_default_ports_and_case():
    fp1 = compute_finding_fingerprint("ws-1", "HDR-005", "HTTPS://Example.COM:443/login#frag", "header:csp")
    fp2 = compute_finding_fingerprint("ws-1", "HDR-005", "https://example.com/login", "header:csp")
    assert fp1 == fp2
    assert len(fp1) == 64


def test_fingerprint_isolated_per_workspace():
    fp1 = compute_finding_fingerprint("ws-1", "HDR-005", "https://example.com/", "header:csp")
    fp2 = compute_finding_fingerprint("ws-2", "HDR-005", "https://example.com/", "header:csp")
    assert fp1 != fp2


def test_normalize_asset_url_preserves_non_default_port():
    assert normalize_asset_url("http://example.com:8080/app#sec") == "http://example.com:8080/app"
