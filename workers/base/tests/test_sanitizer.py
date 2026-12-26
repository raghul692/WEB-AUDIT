"""Unit tests for Evidence Sanitizer."""

import pytest
from workers.base.sanitizer import EvidenceSanitizer, SanitizedEvidence, SECRET_PATTERNS, PII_PATTERNS


class TestEvidenceSanitizer:
    """Tests for the EvidenceSanitizer class."""

    def setup_method(self):
        self.sanitizer = EvidenceSanitizer(strict_mode=True)

    def test_clean_data_no_redactions(self):
        data = b"<html><body>Hello World</body></html>"
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is False
        assert result.redactions_count == 0
        assert b"Hello World" in result.data
        assert len(result.sha256) == 64

    def test_authorization_header_redacted(self):
        data = b'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert result.redactions_count > 0
        assert b"Bearer" not in result.data or b"[REDACTED]" in result.data
        assert b"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" not in result.data

    def test_cookie_header_redacted(self):
        data = b'Cookie: session=abc123; tracking=xyz789'
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"session=abc123" not in result.data

    def test_set_cookie_redacted(self):
        data = b'Set-Cookie: session=abc123; Path=/; HttpOnly'
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"session=abc123" not in result.data

    def test_email_pii_redacted(self):
        data = b"Contact us at admin@example.com for support"
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"admin@example.com" not in result.data
        assert b"[EMAIL_REDACTED]" in result.data

    def test_api_key_redacted(self):
        data = b'api_key=sk-live-1234567890abcdef'
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"sk-live-1234567890abcdef" not in result.data

    def test_password_in_url_redacted(self):
        data = b"http://example.com/login?password=secret123"
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"secret123" not in result.data

    def test_ssn_redacted(self):
        data = b"SSN: 123-45-6789"
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"123-45-6789" not in result.data
        assert b"[SSN_REDACTED]" in result.data

    def test_phone_redacted(self):
        data = b"Call 555-123-4567"
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"555-123-4567" not in result.data

    def test_credit_card_redacted(self):
        data = b"Card: 4111-1111-1111-1111"
        result = self.sanitizer.sanitize(data)
        assert result.sanitized is True
        assert b"4111-1111-1111-1111" not in result.data

    def test_sha256_hash(self):
        data = b"test data"
        result = self.sanitizer.sanitize(data)
        import hashlib
        expected = hashlib.sha256(result.data).hexdigest()
        assert result.sha256 == expected

    def test_strict_mode_false_no_pii_redaction(self):
        sanitizer = EvidenceSanitizer(strict_mode=False)
        data = b"Contact admin@example.com"
        result = sanitizer.sanitize(data)
        # PII should NOT be redacted in non-strict mode
        assert b"admin@example.com" in result.data

    def test_redact_headers(self):
        headers = {
            "Authorization": "Bearer token123",
            "Cookie": "session=abc",
            "Content-Type": "application/json",
            "X-Custom": "value"
        }
        result = self.sanitizer.redact_headers(headers)
        assert result["Authorization"] == "[REDACTED]"
        assert result["Cookie"] == "[REDACTED]"
        assert result["Content-Type"] == "application/json"
        assert result["X-Custom"] == "value"

    def test_redact_json_recursive(self):
        data = {
            "username": "john",
            "password": "secret123",
            "nested": {
                "api_key": "sk-12345",
                "safe": "value"
            },
            "list": ["a", {"token": "abc123"}]
        }
        result = self.sanitizer.redact_json(data)
        assert result["password"] == "[REDACTED]"
        assert result["username"] == "john"
        assert result["nested"]["api_key"] == "[REDACTED]"
        assert result["nested"]["safe"] == "value"
        assert result["list"][1]["token"] == "[REDACTED]"

    def test_sanitize_for_llm(self):
        data = {
            "findings": [
                {"rule_id": "sec-001", "title": "Missing header", "password": "secret"}
            ],
            "contact": "admin@example.com"
        }
        result = self.sanitizer.sanitize_for_llm(data)
        assert "secret" not in result
        assert "admin@example.com" not in result
        assert "[REDACTED]" in result

    def test_cookie_audit_metadata_preserved_while_raw_cookie_values_redacted(self):
        payload = {
            "cookie_issues": [
                {
                    "cookie_name": "_octo",
                    "missing_flags": ["HttpOnly"],
                    "http_only": False,
                    "secure": True,
                    "same_site": "Lax",
                },
                {
                    "cookie_name": "Cookie: bad=secret_inline",
                    "missing_flags": ["Secure"],
                    "token": "should_be_redacted",
                },
            ],
            "raw_cookie_leak": "Set-Cookie: session=supersecretvalue123; HttpOnly",
            "cookie": "session=abc123",
        }
        redacted = self.sanitizer.redact_json(payload)
        assert isinstance(redacted["cookie_issues"], list)
        assert redacted["cookie_issues"][0]["cookie_name"] == "_octo"
        assert redacted["cookie_issues"][0]["missing_flags"] == ["HttpOnly"]
        assert redacted["cookie_issues"][0]["http_only"] is False
        assert redacted["cookie"] == "[REDACTED]"
        assert "supersecretvalue123" not in redacted["raw_cookie_leak"]
        assert redacted["cookie_issues"][1]["token"] == "[REDACTED]"
        assert "secret_inline" not in redacted["cookie_issues"][1]["cookie_name"]


class TestSanitizedEvidence:
    """Tests for SanitizedEvidence dataclass."""

    def test_creation(self):
        evidence = SanitizedEvidence(
            data=b"test",
            sanitized=True,
            sha256="abc123",
            redactions_count=1
        )
        assert evidence.data == b"test"
        assert evidence.sanitized is True
        assert evidence.sha256 == "abc123"
        assert evidence.redactions_count == 1