"""Structured stdlib JSON logging with automatic secret redaction."""

from __future__ import annotations

import contextvars
import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="")

_REDACTION_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(?i)(authorization\s*[:=]\s*)[^\r\n,;\"']+"), r"\1[REDACTED]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9\-._~+/]+=*"), r"\1[REDACTED]"),
    (re.compile(r"(?i)((?:set-)?cookie\s*[:=]\s*)[^\r\n]+"), r"\1[REDACTED]"),
    (re.compile(r"(?i)(password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|encryption[_-]?key)(\s*[:=]\s*[\"']?)[^\s\"',;]+"), r"\1\2[REDACTED]"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"), "[JWT_REDACTED]"),
    (re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"), "[PRIVATE_KEY_REDACTED]"),
    (re.compile(r"(?i)(postgresql|postgres|mysql|redis|rediss)://[^:\s/]+:[^@\s]+@"), r"\1://[REDACTED]:[REDACTED]@"),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b"), "[GH_TOKEN_REDACTED]"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"), "[GH_PAT_REDACTED]"),
    (re.compile(r"\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b"), "[STRIPE_KEY_REDACTED]"),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b"), "[SLACK_TOKEN_REDACTED]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[AWS_KEY_REDACTED]"),
    (re.compile(r"\bwa_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{12,}\b"), "[API_KEY_REDACTED]"),
]

_SENSITIVE_FIELDS = {
    "password",
    "secret",
    "token",
    "authorization",
    "cookie",
    "set-cookie",
    "api_key",
    "apikey",
    "encryption_key",
    "dsn",
    "passphrase",
}


def redact_text(value: str) -> str:
    """Redact credentials, tokens, and private keys from arbitrary log text."""
    result = value
    for pattern, replacement in _REDACTION_PATTERNS:
        result = pattern.sub(replacement, result)
    return result


def redact_mapping(data: dict[str, Any]) -> dict[str, Any]:
    """Return a shallow-sanitized mapping suitable for structured log emission."""
    cleaned: dict[str, Any] = {}
    for key, val in data.items():
        if key.lower() in _SENSITIVE_FIELDS:
            cleaned[key] = "[REDACTED]"
        elif isinstance(val, str):
            cleaned[key] = redact_text(val)
        elif isinstance(val, dict):
            cleaned[key] = redact_mapping(val)
        else:
            cleaned[key] = val
    return cleaned


class SecretRedactionFilter(logging.Filter):
    """Logging filter that redacts secrets from message and extra metadata."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
            record.msg = redact_text(rendered)
            record.args = ()
        except Exception:
            record.msg = "[LOG_FORMAT_ERROR]"
            record.args = ()
        return True


class JsonLogFormatter(logging.Formatter):
    """Compact UTC JSON log formatter aligned with OpenTelemetry correlation."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_text(record.getMessage()),
        }
        req_id = getattr(record, "request_id", None) or request_id_var.get()
        if req_id:
            payload["request_id"] = req_id
        extra_fields = getattr(record, "fields", None)
        if isinstance(extra_fields, dict):
            payload.update(redact_mapping(extra_fields))
        if record.exc_info:
            payload["exception"] = redact_text(self.formatException(record.exc_info))
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Configure root stdlib logging with JSON output and secret redaction."""
    root = logging.getLogger()
    log_level = getattr(logging, level.upper(), logging.INFO)
    root.setLevel(log_level)

    handler = logging.StreamHandler()
    handler.setFormatter(JsonLogFormatter())
    handler.addFilter(SecretRedactionFilter())

    root.handlers.clear()
    root.addHandler(handler)
