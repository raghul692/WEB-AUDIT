"""Strict 9-status Finding Governance Policy & Resolution Guards."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlparse

ALL_WORKFLOW_STATUSES = {
    "new",
    "triaged",
    "accepted",
    "in_progress",
    "fixed_pending_verification",
    "resolved",
    "accepted_risk",
    "false_positive",
    "reopened",
}

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "new": {"triaged", "accepted", "in_progress", "accepted_risk", "false_positive", "fixed_pending_verification", "resolved"},
    "triaged": {"accepted", "in_progress", "accepted_risk", "false_positive", "fixed_pending_verification", "resolved"},
    "accepted": {"in_progress", "accepted_risk", "false_positive", "fixed_pending_verification", "resolved"},
    "in_progress": {"fixed_pending_verification", "accepted_risk", "false_positive", "resolved", "accepted"},
    "fixed_pending_verification": {"resolved", "reopened", "in_progress", "accepted_risk", "false_positive"},
    "resolved": {"reopened"},
    "accepted_risk": {"reopened", "triaged", "in_progress", "fixed_pending_verification", "resolved"},
    "false_positive": {"reopened", "triaged"},
    "reopened": {"triaged", "accepted", "in_progress", "fixed_pending_verification", "accepted_risk", "false_positive", "resolved"},
}


def validate_git_link(git_link: Optional[str]) -> Optional[str]:
    if git_link is None or not git_link.strip():
        return None
    cleaned = git_link.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("https", "http") or not parsed.hostname:
        raise ValueError("git_link must be a valid http(s) URL")
    return cleaned


def validate_status_transition(
    *,
    old_status: str,
    new_status: str,
    actor_role: str,
    rationale: Optional[str],
    manual_resolution_approved: bool,
    retest_verified: bool,
    accepted_risk_expires_at: Optional[datetime],
) -> None:
    """Enforce strict 9-status governance rules.

    CRITICAL: `not_reproducible` alone is NEVER accepted as proof for `resolved`.
    Direct `resolved` requires either `retest_verified=True` (compatible completed retest)
    OR explicit manual resolution approval (`manual_resolution_approved=True` + rationale >= 10 chars
    + actor role in owner/admin/analyst).
    """
    if new_status not in ALL_WORKFLOW_STATUSES:
        raise ValueError(f"Unsupported workflow status: {new_status}")

    if new_status != old_status and new_status not in ALLOWED_TRANSITIONS.get(old_status, set()):
        raise ValueError(f"Invalid status transition: {old_status} -> {new_status}")

    if new_status == "resolved":
        if retest_verified:
            return
        clean_rat = (rationale or "").strip()
        if manual_resolution_approved and len(clean_rat) >= 10 and actor_role in ("owner", "admin", "analyst"):
            return
        raise ValueError(
            "Cannot mark finding resolved without a passing compatible retest or "
            "owner/admin/analyst manual resolution approval with rationale (>=10 chars). "
            "`not_reproducible` alone never permits `resolved`."
        )

    if new_status == "false_positive" and len((rationale or "").strip()) < 5:
        raise ValueError("Marking a finding false_positive requires a rationale (>=5 chars)")

    if new_status == "accepted_risk":
        if accepted_risk_expires_at is None:
            raise ValueError("accepted_risk requires an expiry date (accepted_risk_expires_at)")
        exp = (
            accepted_risk_expires_at.replace(tzinfo=timezone.utc)
            if accepted_risk_expires_at.tzinfo is None
            else accepted_risk_expires_at
        )
        if exp <= datetime.now(timezone.utc):
            raise ValueError("accepted_risk_expires_at must be in the future")
