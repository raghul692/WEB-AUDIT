"""Governance, evidence access logs, notifications, deletion lifecycle, branding & secrets vault models."""

from __future__ import annotations

import uuid

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, func

from app.db.base import Base
from app.models.types import JSONType, UUIDType


class SecretVaultEntry(Base):
    """Encrypted envelope store for opaque secret references (local/dev broker)."""

    __tablename__ = "secret_vault_entries"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    secret_ref = Column(String(255), nullable=False, unique=True)
    purpose = Column(String(64), nullable=False)
    ciphertext = Column(Text, nullable=False)
    key_version = Column(Integer, nullable=False, default=1)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    rotated_at = Column(DateTime(timezone=True), nullable=True)


class EvidenceAccessEvent(Base):
    """Append-only access log for evidence artifacts and shared reports."""

    __tablename__ = "evidence_access_events"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    artifact_id = Column(UUIDType, ForeignKey("evidence_artifacts.id", ondelete="SET NULL"), nullable=True, index=True)
    report_id = Column(UUIDType, ForeignKey("reports.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_id = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_label = Column(String(120), nullable=False, default="workspace_member")
    action = Column(String(64), nullable=False)
    request_id = Column(String(100), nullable=True)
    event_metadata = Column("metadata", JSONType, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(UUIDType, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    channel = Column(String(32), nullable=False, default="in_app")
    event_type = Column(String(100), nullable=False)
    title = Column(String(255), nullable=False)
    body = Column(Text, nullable=False, default="")
    delivery_status = Column(String(32), nullable=False, default="delivered")
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class LegalHold(Base):
    __tablename__ = "legal_holds"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    reason = Column(Text, nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    created_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    released_at = Column(DateTime(timezone=True), nullable=True)


class DeletionRequest(Base):
    __tablename__ = "deletion_requests"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    requested_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(32), nullable=False, default="pending")
    stages = Column(JSONType, nullable=False, default=list)
    blocked_reason = Column(Text, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DeletionTombstone(Base):
    """Immutable proof of completed tenant deletion (no personal data)."""

    __tablename__ = "deletion_tombstones"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id_hash = Column(String(64), nullable=False, unique=True)
    purged_objects_count = Column(Integer, nullable=False, default=0)
    purged_secrets_count = Column(Integer, nullable=False, default=0)
    receipt_sha256 = Column(String(64), nullable=False)
    completed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ReportBrandProfile(Base):
    __tablename__ = "report_brand_profiles"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, unique=True)
    agency_name = Column(String(120), nullable=False)
    accent_hex = Column(String(16), nullable=False, default="#C79056")
    footer_disclaimer = Column(Text, nullable=True)
    logo_storage_key = Column(String(500), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class ReportSnapshot(Base):
    """Frozen immutable report snapshot decoupling PDF rendering from mutable rows."""

    __tablename__ = "report_snapshots"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    report_id = Column(UUIDType, ForeignKey("reports.id", ondelete="CASCADE"), nullable=False, unique=True)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    snapshot_payload = Column(JSONType, nullable=False, default=dict)
    snapshot_sha256 = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
