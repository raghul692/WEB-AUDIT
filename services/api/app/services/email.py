"""SMTP / Mailpit email adapter with strict APP_ENV == 'test' capture mailbox."""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage
from typing import Any

from app.core.config import settings

logger = logging.getLogger("website-audit.email")

# STRICTLY gated behind APP_ENV == "test" — never populated in dev or prod.
_TEST_OUTBOX: list[dict[str, Any]] = []


def get_test_outbox() -> list[dict[str, Any]]:
    """Return captured test emails only when APP_ENV == 'test'."""
    if settings.app_env.strip().lower() != "test":
        raise RuntimeError("Test outbox is strictly disabled outside APP_ENV=test.")
    return list(_TEST_OUTBOX)


def clear_test_outbox() -> None:
    """Clear captured test emails only when APP_ENV == 'test'."""
    if settings.app_env.strip().lower() != "test":
        return
    _TEST_OUTBOX.clear()


def send_email(to_address: str, subject: str, body_text: str, metadata: dict[str, Any] | None = None) -> bool:
    """Send plain-text email via SMTP/Mailpit, or capture strictly in APP_ENV=test."""
    if settings.app_env.strip().lower() == "test":
        _TEST_OUTBOX.append(
            {
                "to": to_address,
                "subject": subject,
                "body": body_text,
                "metadata": metadata or {},
            }
        )
        return True

    msg = EmailMessage()
    msg["From"] = settings.smtp_from
    msg["To"] = to_address
    msg["Subject"] = subject
    msg.set_content(body_text)

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=5) as smtp:
            if settings.smtp_use_tls:
                smtp.starttls()
            if settings.smtp_user and settings.smtp_password:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(msg)
        return True
    except OSError as exc:
        logger.warning("SMTP dispatch failed (%s:%s): %s", settings.smtp_host, settings.smtp_port, type(exc).__name__)
        return False
