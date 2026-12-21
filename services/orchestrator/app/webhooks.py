"""HMAC-SHA256 Replay-Protected Webhook Dispatcher using SSRFSafeHttpClient (IP pinning)."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import Any, Dict, Optional

from workers.base.egress_validator import SSRFError, SSRFSafeHttpClient

ALLOWED_WEBHOOK_EVENTS = {
    "scan.queued",
    "scan.started",
    "scan.completed",
    "scan.failed",
    "scan.cancelled",
    "finding.created",
    "finding.status_changed",
    "finding.retested",
    "report.ready",
    "integration.authorization_expiring",
    "webhook.test",
}


def sign_webhook_payload(secret: str, timestamp: str, delivery_id: str, raw_body: bytes) -> str:
    """Compute HMAC-SHA256 signature over timestamp, delivery_id, and raw body."""
    signed_content = f"{timestamp}.{delivery_id}.".encode("utf-8") + raw_body
    digest = hmac.new(secret.encode("utf-8"), signed_content, hashlib.sha256).hexdigest()
    return f"t={timestamp},id={delivery_id},v1={digest}"


def verify_webhook_signature(
    secret: str,
    timestamp: str,
    delivery_id: str,
    raw_body: bytes,
    header_value: str,
    max_age_seconds: int = 300,
) -> bool:
    """Verify HMAC signature and reject stale timestamps."""
    try:
        ts_int = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts_int) > max_age_seconds:
        return False
    expected = sign_webhook_payload(secret, timestamp, delivery_id, raw_body)
    return hmac.compare_digest(expected, header_value)


async def deliver_webhook(
    url: str,
    secret: str,
    event_type: str,
    delivery_id: str,
    payload: Dict[str, Any],
    allow_local_hosts: Optional[set[str]] = None,
    allowed_ports: Optional[set[int]] = None,
) -> Dict[str, Any]:
    """Deliver signed webhook through SSRFSafeHttpClient (connect-time IP pinning, no redirects)."""
    if event_type not in ALLOWED_WEBHOOK_EVENTS:
        raise ValueError(f"Unsupported webhook event: {event_type}")

    raw_body = json.dumps(
        {"event": event_type, "delivery_id": delivery_id, "data": payload},
        sort_keys=True,
    ).encode("utf-8")
    payload_hash = hashlib.sha256(raw_body).hexdigest()
    ts = str(int(time.time()))
    signature = sign_webhook_payload(secret, ts, delivery_id, raw_body)

    headers = {
        "Content-Type": "application/json",
        "X-WebsiteAudit-Event": event_type,
        "X-WebsiteAudit-Delivery": delivery_id,
        "X-WebsiteAudit-Timestamp": ts,
        "X-WebsiteAudit-Signature": signature,
    }
    try:
        async with SSRFSafeHttpClient(
            max_redirects=0,
            max_response_size_mb=1,
            timeout=10.0,
            allowed_ports=allowed_ports,
            allow_local_hosts=allow_local_hosts,
        ) as client:
            resp = await client.post(url, headers=headers, content=raw_body)
        return {
            "status": "delivered" if 200 <= resp.status_code < 300 else "failed",
            "response_code": resp.status_code,
            "response_body": resp.text[:500],
            "payload_hash": payload_hash,
        }
    except (SSRFError, Exception) as exc:
        return {
            "status": "failed",
            "response_code": None,
            "response_body": f"{type(exc).__name__}: {str(exc)[:400]}",
            "payload_hash": payload_hash,
        }
