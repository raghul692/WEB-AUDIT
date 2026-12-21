"""Domain Ownership Verification Service (DNS TXT, HTTP .well-known & Revocation)."""

from __future__ import annotations

import asyncio
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
from urllib.parse import urljoin
from uuid import UUID

import dns.resolver
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ownership_challenge import OwnershipChallenge
from app.models.scan_run import ScanEvent, ScanRun
from app.models.target import Target, TargetDomain
from workers.base.egress_validator import SSRFSafeHttpClient

ACTIVE_SCAN_STATES = ("queued", "validating", "discovering", "scanning", "normalizing", "reporting")


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class VerificationService:
    """Handles domain ownership verification challenges and revocation."""

    CHALLENGE_EXPIRY_HOURS = 48
    VERIFICATION_TTL_DAYS = 90

    @staticmethod
    def generate_token() -> str:
        return secrets.token_urlsafe(32)

    @staticmethod
    def generate_dns_txt_record(token: str) -> str:
        return f"website-audit-verification={token}"

    @staticmethod
    def get_http_file_path(token: str) -> str:
        return f"/.well-known/website-audit/{token}"

    @staticmethod
    async def create_challenge(
        session: AsyncSession,
        workspace_id: UUID,
        target_id: UUID,
        challenge_type: str,
    ) -> Tuple[OwnershipChallenge, str, str]:
        """Invalidate pending challenges and create a new single-use hashed challenge."""
        now = datetime.now(timezone.utc)
        await session.execute(
            update(OwnershipChallenge)
            .where(OwnershipChallenge.target_id == target_id)
            .where(OwnershipChallenge.verified_at.is_(None))
            .where(OwnershipChallenge.expires_at > now)
            .values(expires_at=now, result="superseded")
        )
        await session.flush()

        token = VerificationService.generate_token()
        expires_at = now + timedelta(hours=VerificationService.CHALLENGE_EXPIRY_HOURS)
        challenge = OwnershipChallenge(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            target_id=target_id,
            challenge_type=challenge_type,
            token_hash=_hash_token(token),
            token_preview=token[:8],
            expires_at=expires_at,
            result="pending",
        )
        session.add(challenge)
        await session.flush()

        instruction = (
            VerificationService.generate_dns_txt_record(token)
            if challenge_type == "dns_txt"
            else VerificationService.get_http_file_path(token)
        )
        return challenge, token, instruction

    @staticmethod
    def lookup_dns_txt(hostname: str, expected_value: str) -> bool:
        """Query live DNS TXT records for the verification token."""
        try:
            answers = dns.resolver.resolve(hostname, "TXT", lifetime=4.0)
            for rdata in answers:
                txt = "".join(
                    s.decode("utf-8", errors="ignore") if isinstance(s, bytes) else str(s)
                    for s in getattr(rdata, "strings", [str(rdata)])
                )
                if expected_value in txt:
                    return True
        except Exception:
            return False
        return False

    @staticmethod
    async def lookup_dns_txt_async(hostname: str, expected_value: str) -> bool:
        """Non-blocking DNS TXT lookup running on worker threadpool."""
        return await asyncio.to_thread(VerificationService.lookup_dns_txt, hostname, expected_value)

    @staticmethod
    async def fetch_http_proof(base_url: str, token: str) -> bool:
        """Fetch /.well-known/website-audit/{token} over SSRF-safe client."""
        proof_url = urljoin(base_url.rstrip("/") + "/", VerificationService.get_http_file_path(token).lstrip("/"))
        try:
            async with SSRFSafeHttpClient(timeout=10.0) as client:
                resp = await client.get(proof_url)
                return resp.status_code == 200 and token in resp.text
        except Exception:
            return False

    @staticmethod
    async def verify_challenge(
        session: AsyncSession,
        target: Target,
        token: str,
        challenge_type: str,
        require_live_proof: bool = True,
    ) -> bool:
        """Verify token against hashed challenge and live DNS/HTTP proof."""
        now = datetime.now(timezone.utc)
        token_digest = _hash_token(token)
        result = await session.execute(
            select(OwnershipChallenge).where(
                OwnershipChallenge.target_id == target.id,
                OwnershipChallenge.challenge_type == challenge_type,
                OwnershipChallenge.token_hash == token_digest,
                OwnershipChallenge.verified_at.is_(None),
                OwnershipChallenge.expires_at > now,
            )
        )
        challenge = result.scalar_one_or_none()
        if not challenge:
            return False

        if require_live_proof:
            if challenge_type == "dns_txt":
                ok = await VerificationService.lookup_dns_txt_async(
                    target.canonical_host, VerificationService.generate_dns_txt_record(token)
                )
            else:
                ok = await VerificationService.fetch_http_proof(target.url, token)
            if not ok:
                return False

        challenge.verified_at = now
        challenge.result = "verified"
        target.verified = True
        target.verification_method = challenge_type
        target.verified_at = now
        target.verification_expires_at = now + timedelta(days=VerificationService.VERIFICATION_TTL_DAYS)
        target.updated_at = now

        td = (
            await session.execute(
                select(TargetDomain).where(
                    TargetDomain.target_id == target.id,
                    TargetDomain.hostname == target.canonical_host,
                )
            )
        ).scalar_one_or_none()
        if td:
            td.verification_method = challenge_type
            td.proof_digest = token_digest
            td.verified_at = now
        else:
            session.add(
                TargetDomain(
                    id=uuid.uuid4(),
                    workspace_id=target.workspace_id,
                    target_id=target.id,
                    hostname=target.canonical_host,
                    verification_method=challenge_type,
                    proof_digest=token_digest,
                    verified_at=now,
                )
            )
        await session.flush()
        return True

    @staticmethod
    async def revoke_verification(
        session: AsyncSession,
        target: Target,
        actor_id: UUID,
    ) -> list[str]:
        """Revoke domain ownership proof and auto-cancel queued/active deep scans."""
        now = datetime.now(timezone.utc)
        target.verified = False
        target.verification_method = None
        target.verified_at = None
        target.verification_expires_at = None
        target.updated_at = now

        await session.execute(
            update(OwnershipChallenge)
            .where(OwnershipChallenge.target_id == target.id)
            .where(OwnershipChallenge.result.in_(["pending", "verified"]))
            .values(result="revoked", expires_at=now)
        )

        active_runs = (
            await session.execute(
                select(ScanRun).where(
                    ScanRun.workspace_id == target.workspace_id,
                    ScanRun.target_id == target.id,
                    ScanRun.mode == "deep",
                    ScanRun.state.in_(ACTIVE_SCAN_STATES),
                )
            )
        ).scalars().all()

        cancelled_ids: list[str] = []
        for sr in active_runs:
            sr.state = "cancelled"
            sr.stop_reason = "scope_revoked"
            sr.completed_at = now
            cancelled_ids.append(str(sr.id))
            session.add(
                ScanEvent(
                    id=uuid.uuid4(),
                    workspace_id=target.workspace_id,
                    scan_run_id=sr.id,
                    event_type="scan.cancelled",
                    actor_id=actor_id,
                    actor_service="api",
                    event_metadata={"reason": "scope_revoked", "target_id": str(target.id)},
                )
            )

        await session.flush()
        return cancelled_ids

    @staticmethod
    async def get_challenge_status(session: AsyncSession, target_id: UUID) -> Optional[dict]:
        challenge = (
            await session.execute(
                select(OwnershipChallenge)
                .where(OwnershipChallenge.target_id == target_id)
                .order_by(OwnershipChallenge.created_at.desc())
            )
        ).scalars().first()
        if not challenge:
            return None
        now = datetime.now(timezone.utc)
        exp = challenge.expires_at
        if exp and exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        return {
            "challenge_id": str(challenge.id),
            "challenge_type": challenge.challenge_type,
            "token_preview": challenge.token_preview,
            "verified": challenge.verified_at is not None,
            "verified_at": challenge.verified_at.isoformat() if challenge.verified_at else None,
            "expires_at": challenge.expires_at.isoformat() if challenge.expires_at else None,
            "is_expired": bool(exp and exp < now),
            "result": challenge.result,
        }
