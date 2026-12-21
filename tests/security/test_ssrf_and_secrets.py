"""Security Release Gate: SSRF, DNS Rebinding, Port Blocking & Secret Redaction Tests."""

from __future__ import annotations

from unittest.mock import patch
import pytest

from workers.base.egress_validator import (
    SSRFError,
    SSRFSafeHttpClient,
    check_redirect_hop,
    validate_url,
)
from workers.base.sanitizer import EvidenceSanitizer


@pytest.mark.parametrize(
    "blocked_url",
    [
        "http://127.0.0.1/",
        "http://10.0.0.1/",
        "http://172.16.0.5/",
        "http://192.168.1.10/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "http://[::ffff:10.0.0.1]/",
        "http://[::ffff:169.254.169.254]/",
        "http://localhost/admin",
        "http://metadata.google.internal/",
        "http://internal.service.local/",
        "file:///etc/passwd",
        "gopher://127.0.0.1:6379/",
        "http://user:pass@93.184.216.34/",
        "https://93.184.216.34:22/",
        "https://93.184.216.34:5432/",
        "https://93.184.216.34:6379/",
        "https://93.184.216.34:8080/",
    ],
)
def test_ssrf_blocks_prohibited_destinations_and_ports(blocked_url: str):
    with pytest.raises(SSRFError):
        validate_url(blocked_url)


def test_dns_rebinding_from_public_to_private_ip_blocked():
    pinned_ips = ["93.184.216.34"]
    with patch("workers.base.egress_validator.socket.getaddrinfo") as mock_dns:
        mock_dns.return_value = [(2, 1, 6, "", ("127.0.0.1", 0))]
        assert check_redirect_hop("https://rebind.example.org/next", pinned_ips) is False


def test_redirect_to_private_ip_blocked():
    pinned_ips = ["93.184.216.34"]
    with patch("workers.base.egress_validator.socket.getaddrinfo") as mock_dns:
        mock_dns.return_value = [(2, 1, 6, "", ("169.254.169.254", 0))]
        assert check_redirect_hop("http://169.254.169.254/latest/meta-data/", pinned_ips) is False


def test_sanitizer_redacts_canary_secrets_and_pii_before_persistence_and_llm():
    sanitizer = EvidenceSanitizer(strict_mode=True)
    canary_token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.CANARY_SECRET_999"
    canary_payload = {
        "headers": {
            "Authorization": f"Bearer {canary_token}",
            "Cookie": "wa_session=CANARY_COOKIE_SECRET_123",
            "Set-Cookie": "session_id=CANARY_SET_COOKIE; HttpOnly",
            "Content-Type": "text/html",
        },
        "body_excerpt": f"User email alice.canary@example.com with api_key=sk-live-CANARYKEY12345 and SSN 123-45-6789",
    }

    llm_prompt_str = sanitizer.sanitize_for_llm(canary_payload)
    assert canary_token not in llm_prompt_str
    assert "CANARY_COOKIE_SECRET_123" not in llm_prompt_str
    assert "CANARY_SET_COOKIE" not in llm_prompt_str
    assert "alice.canary@example.com" not in llm_prompt_str
    assert "sk-live-CANARYKEY12345" not in llm_prompt_str
    assert "123-45-6789" not in llm_prompt_str
    assert "[REDACTED]" in llm_prompt_str

    raw_bytes = f"Authorization: Bearer {canary_token}\nContact: alice.canary@example.com".encode("utf-8")
    sanitized_ev = sanitizer.sanitize(raw_bytes)
    assert sanitized_ev.sanitized is True
    assert canary_token.encode() not in sanitized_ev.data
    assert b"alice.canary@example.com" not in sanitized_ev.data
