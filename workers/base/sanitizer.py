"""Hardened Evidence Sanitizer/Redactor.

Strips/redacts Authorization headers, cookies, tokens, JWTs, API keys, private keys,
DB DSNs, passwords, and raw PII before persisting to storage, DB, logs, PDFs, or LLMs.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from typing import Any, Dict

# Non-secret structural metadata keys that happen to contain "key"/"token"
_SAFE_METADATA_KEYS = {
    "storage_key",
    "idempotency_key",
    "key_version",
    "sort_key",
    "cache_key",
    "rule_key",
    "scope_key",
    "primary_key",
    "foreign_key",
    "key_prefix",
    "token_preview",
}

# Structural cookie-audit metadata keys (never raw cookie values; children still sanitized)
_SAFE_AUDIT_METADATA_KEYS = {
    "cookie_issues",
    "cookie_name",
    "missing_flags",
    "http_only",
    "secure",
    "same_site",
}

SECRET_PATTERNS = [
    (re.compile(r"Authorization\s*:\s*[^\r\n]+", re.IGNORECASE), "Authorization: [REDACTED]"),
    (re.compile(r"Cookie\s*:\s*[^\r\n]+", re.IGNORECASE), "Cookie: [REDACTED]"),
    (re.compile(r"Set-Cookie\s*:\s*[^\r\n]+", re.IGNORECASE), "Set-Cookie: [REDACTED]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9\-\._~+\/]+=*", re.IGNORECASE), "Bearer [REDACTED]"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"), "[JWT_REDACTED]"),
    (re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"), "[PRIVATE_KEY_REDACTED]"),
    (re.compile(r"(?i)(postgresql|postgres|mysql|redis|rediss)://[^:\s/]+:[^@\s]+@"), r"\1://[REDACTED]:[REDACTED]@"),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b"), "[GH_TOKEN_REDACTED]"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"), "[GH_PAT_REDACTED]"),
    (re.compile(r"\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b"), "[STRIPE_KEY_REDACTED]"),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b"), "[SLACK_TOKEN_REDACTED]"),
    (re.compile(r"\bAIza[0-9A-Za-z\-_]{30,}\b"), "[GOOGLE_API_KEY_REDACTED]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[AWS_ACCESS_KEY_REDACTED]"),
    (re.compile(r"\bwa_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{12,}\b"), "[API_KEY_REDACTED]"),
    (re.compile(r"(?:api[_-]?key|apikey)\s*[:=]\s*[^\s&]+", re.IGNORECASE), "api_key: [REDACTED]"),
    (re.compile(r"([?&])(password|pass)=[^&]*", re.IGNORECASE), r"\1\2=[REDACTED]"),
    (re.compile(r"(?:secret|token|password)\s*[:=]\s*[^\s&,;\"']{6,}", re.IGNORECASE), "[REDACTED]"),
]

PII_PATTERNS = [
    (re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}"), "[EMAIL_REDACTED]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[SSN_REDACTED]"),
    (re.compile(r"\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b"), "[CARD_REDACTED]"),
    (re.compile(r"\b\d{3}[-\s.]?\d{3}[-\s.]?\d{4}\b"), "[PHONE_REDACTED]"),
]

_SENSITIVE_HEADERS = {
    "authorization",
    "cookie",
    "set-cookie",
    "x-api-key",
    "x-auth-token",
    "x-access-token",
    "proxy-authorization",
}


@dataclass
class SanitizedEvidence:
    data: bytes
    sanitized: bool
    sha256: str
    redactions_count: int


class EvidenceSanitizer:
    """Sanitizes evidence artifacts before persistence or LLM prompting."""

    def __init__(self, strict_mode: bool = True):
        self.strict_mode = strict_mode

    def sanitize(self, data: bytes) -> SanitizedEvidence:
        text = data.decode("utf-8", errors="replace") if isinstance(data, bytes) else str(data)
        redactions_count = 0

        for pattern, replacement in SECRET_PATTERNS:
            matches = pattern.findall(text)
            if matches:
                redactions_count += len(matches)
                text = pattern.sub(replacement, text)

        if self.strict_mode:
            for pattern, replacement in PII_PATTERNS:
                matches = pattern.findall(text)
                if matches:
                    redactions_count += len(matches)
                    text = pattern.sub(replacement, text)

        sanitized_bytes = text.encode("utf-8")
        return SanitizedEvidence(
            data=sanitized_bytes,
            sanitized=redactions_count > 0,
            sha256=hashlib.sha256(sanitized_bytes).hexdigest(),
            redactions_count=redactions_count,
        )

    def redact_headers(self, headers: Dict[str, str]) -> Dict[str, str]:
        return {
            key: ("[REDACTED]" if key.lower() in _SENSITIVE_HEADERS else value)
            for key, value in headers.items()
        }

    def redact_json(self, data: Any) -> Any:
        if isinstance(data, dict):
            redacted: Dict[str, Any] = {}
            for key, value in data.items():
                key_lower = key.lower()
                if key_lower in _SAFE_METADATA_KEYS:
                    redacted[key] = value
                elif key_lower in _SAFE_AUDIT_METADATA_KEYS:
                    redacted[key] = self.redact_json(value)
                elif any(
                    s in key_lower
                    for s in ("password", "secret", "token", "apikey", "api_key", "auth", "credential", "cookie", "session", "private_key", "dsn")
                ):
                    redacted[key] = "[REDACTED]"
                else:
                    redacted[key] = self.redact_json(value)
            return redacted
        if isinstance(data, list):
            return [self.redact_json(item) for item in data]
        if isinstance(data, str):
            return self.sanitize(data.encode("utf-8")).data.decode("utf-8")
        return data

    def sanitize_for_llm(self, data: Any) -> str:
        text = json.dumps(self.redact_json(data), indent=2) if isinstance(data, (dict, list)) else str(data)
        return self.sanitize(text.encode("utf-8")).data.decode("utf-8")
