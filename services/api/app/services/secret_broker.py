"""Encrypted Secret Broker (Fernet Envelope locally; KMS/Vault adapter interface for prod)."""

from __future__ import annotations

import base64
import hashlib
import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.governance import SecretVaultEntry


def _derive_fernet_key(raw_seed: str) -> bytes:
    """Derive a deterministic 32-byte URL-safe base64 Fernet key from shared ENCRYPTION_KEY."""
    digest = hashlib.sha256(raw_seed.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def get_fernet(encryption_key: Optional[str] = None) -> Fernet:
    seed = encryption_key if encryption_key is not None else settings.encryption_key
    return Fernet(_derive_fernet_key(seed))


def encrypt_secret(plaintext: str, encryption_key: Optional[str] = None) -> str:
    """Encrypt a plaintext secret into a UTF-8 Fernet token."""
    return get_fernet(encryption_key).encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str, encryption_key: Optional[str] = None) -> Optional[str]:
    """Decrypt a Fernet token; returns None if tampered or key mismatches."""
    try:
        return get_fernet(encryption_key).decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None


async def store_secret(
    db: AsyncSession,
    workspace_id: UUID,
    purpose: str,
    plaintext: str,
    secret_ref: Optional[str] = None,
) -> SecretVaultEntry:
    """Persist an encrypted secret in the vault and return the opaque reference entry."""
    ref = secret_ref or f"secret://{purpose}/{uuid.uuid4()}"
    entry = SecretVaultEntry(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        secret_ref=ref,
        purpose=purpose,
        ciphertext=encrypt_secret(plaintext),
        key_version=1,
    )
    db.add(entry)
    await db.flush()
    return entry


async def resolve_secret(
    db: AsyncSession,
    workspace_id: UUID,
    secret_ref: str,
) -> Optional[str]:
    """Resolve and decrypt an active (unrevoked) secret reference for the workspace."""
    res = await db.execute(
        select(SecretVaultEntry).where(
            SecretVaultEntry.workspace_id == workspace_id,
            SecretVaultEntry.secret_ref == secret_ref,
            SecretVaultEntry.revoked_at.is_(None),
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        return None
    return decrypt_secret(entry.ciphertext)


async def rotate_secret(
    db: AsyncSession,
    workspace_id: UUID,
    secret_ref: str,
    new_plaintext: str,
) -> Optional[SecretVaultEntry]:
    """Replace ciphertext and increment key_version on an existing secret ref."""
    res = await db.execute(
        select(SecretVaultEntry).where(
            SecretVaultEntry.workspace_id == workspace_id,
            SecretVaultEntry.secret_ref == secret_ref,
            SecretVaultEntry.revoked_at.is_(None),
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        return None
    entry.ciphertext = encrypt_secret(new_plaintext)
    entry.key_version += 1
    entry.rotated_at = datetime.now(timezone.utc)
    await db.flush()
    return entry


async def revoke_secret(
    db: AsyncSession,
    workspace_id: UUID,
    secret_ref: str,
) -> bool:
    """Revoke a secret reference immediately."""
    res = await db.execute(
        select(SecretVaultEntry).where(
            SecretVaultEntry.workspace_id == workspace_id,
            SecretVaultEntry.secret_ref == secret_ref,
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        return False
    entry.revoked_at = datetime.now(timezone.utc)
    await db.flush()
    return True
