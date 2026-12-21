"""Deep connectors, schedules, CI gates, and Platform Ops models."""

from __future__ import annotations

import uuid

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, func

from app.db.base import Base
from app.models.types import JSONType, UUIDType


class TestIdentity(Base):
    __tablename__ = "test_identities"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String(120), nullable=False)
    role_scope = Column(String(64), nullable=False, default="viewer")
    secret_ref = Column(String(255), nullable=False)
    seeded_object_ids = Column(JSONType, nullable=False, default=list)
    staging_reset_plan = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CloudConfig(Base):
    __tablename__ = "cloud_configs"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(String(50), nullable=False, default="iac_export")
    config_format = Column(String(32), nullable=False, default="json")
    digest = Column(String(64), nullable=False)
    payload_sanitized = Column(JSONType, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ScanSchedule(Base):
    __tablename__ = "scan_schedules"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    cron_expression = Column(String(100), nullable=False)
    timezone = Column(String(64), nullable=False, default="UTC")
    mode = Column(String(20), nullable=False, default="public")
    profile_name = Column(String(100), nullable=False, default="public-standard")
    blackout_windows = Column(JSONType, nullable=False, default=list)
    enabled = Column(Boolean, nullable=False, default=True)
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    next_run_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CiGatePolicy(Base):
    __tablename__ = "ci_gate_policies"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id = Column(UUIDType, ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(120), nullable=False)
    max_critical = Column(Integer, nullable=False, default=0)
    max_high = Column(Integer, nullable=False, default=0)
    min_coverage_pct = Column(Integer, nullable=False, default=80)
    block_on_incomplete = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CircuitBreaker(Base):
    __tablename__ = "circuit_breakers"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    scope_type = Column(String(32), nullable=False)  # global | tenant | domain | pool | engine
    scope_key = Column(String(255), nullable=False, default="*")
    state = Column(String(20), nullable=False, default="closed")  # closed | open
    reason = Column(Text, nullable=True)
    updated_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class DlqEntry(Base):
    __tablename__ = "dlq_entries"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, nullable=True, index=True)
    queue_name = Column(String(64), nullable=False)
    task_name = Column(String(160), nullable=False)
    payload_sanitized = Column(JSONType, nullable=False, default=dict)
    error = Column(Text, nullable=False)
    attempts = Column(Integer, nullable=False, default=1)
    replayed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class AbuseReport(Base):
    __tablename__ = "abuse_reports"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    domain = Column(String(255), nullable=False, index=True)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True)
    reporter_email = Column(String(255), nullable=True)
    reason = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default="open")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DomainBlocklist(Base):
    __tablename__ = "domain_blocklist"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    domain_pattern = Column(String(255), nullable=False, unique=True)
    reason = Column(Text, nullable=False)
    created_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class RulePackRegistry(Base):
    __tablename__ = "rule_packs"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    engine = Column(String(64), nullable=False, index=True)
    version = Column(String(32), nullable=False)
    digest = Column(String(128), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class FormulaVersionRegistry(Base):
    __tablename__ = "formula_versions"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    version = Column(String(32), nullable=False, unique=True)
    weights = Column(JSONType, nullable=False, default=dict)
    normalization_b = Column(JSONType, nullable=False, default=dict)
    is_default = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
