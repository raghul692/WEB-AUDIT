from sqlalchemy import String, Column, DateTime, func, ForeignKey, Numeric, Integer, BigInteger, Text, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JSONType, SCAN_MODE_ENUM, SCAN_STATE_ENUM


class ScanRun(Base):
    __tablename__ = "scan_runs"
    __table_args__ = (
        UniqueConstraint("workspace_id", "idempotency_key", name="uq_scan_run_idempotency"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(UUIDType, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    profile_id = Column(UUIDType, ForeignKey("scan_profiles.id", ondelete="SET NULL"), nullable=True)
    requested_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    mode = Column(SCAN_MODE_ENUM, nullable=False, default="public")
    state = Column(SCAN_STATE_ENUM, nullable=False, default="queued")
    idempotency_key = Column(String(255), nullable=True)
    profile_snapshot = Column(JSONType, nullable=False, default=dict)
    scope_hash = Column(String(64), nullable=False, default="")
    formula_version = Column(String(32), nullable=False, default="1.0.0")
    coverage_pct = Column(Numeric(5, 2), nullable=True)
    risk_score = Column(Numeric(5, 2), nullable=True)
    category_scores = Column(JSONType, nullable=False, default=dict)
    authorization_record = Column(JSONType, nullable=False, default=dict)
    budget_consumed = Column(JSONType, nullable=False, default=dict)
    engine_versions_snapshot = Column(JSONType, nullable=False, default=dict)
    stop_reason = Column(String(120), nullable=True)
    lease_owner = Column(String(160), nullable=True)
    lease_expires_at = Column(DateTime(timezone=True), nullable=True)
    heartbeat_at = Column(DateTime(timezone=True), nullable=True)
    retry_count = Column(Integer, nullable=False, default=0)
    version = Column(Integer, nullable=False, default=1)
    started_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    project = relationship("Project", back_populates="scan_runs")
    target = relationship("Target", back_populates="scan_runs")
    engine_jobs = relationship("EngineJob", back_populates="scan_run", cascade="all, delete-orphan")
    events = relationship("ScanEvent", back_populates="scan_run", cascade="all, delete-orphan")
    assets = relationship("ScanAsset", back_populates="scan_run", cascade="all, delete-orphan")
    occurrences = relationship("Occurrence", back_populates="scan_run", cascade="all, delete-orphan")
    reports = relationship("Report", back_populates="scan_run", cascade="all, delete-orphan")


class ScanEvent(Base):
    __tablename__ = "scan_events"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    event_type = Column(String(100), nullable=False)
    actor_id = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_service = Column(String(100), nullable=True)
    event_metadata = Column("metadata", JSONType, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    scan_run = relationship("ScanRun", back_populates="events")


class ScanAsset(Base):
    __tablename__ = "scan_assets"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    asset_type = Column(String(50), nullable=False, default="page")
    discovered_url = Column(Text, nullable=False)
    canonical_url = Column(Text, nullable=True)
    source = Column(String(100), nullable=False, default="crawler")
    status_code = Column(Integer, nullable=True)
    content_type = Column(String(120), nullable=True)
    response_time_ms = Column(BigInteger, nullable=True)
    fetch_status = Column(String(50), nullable=False, default="pending")
    scope_disposition = Column(String(30), nullable=False, default="include")
    depth = Column(Integer, nullable=False, default=0)
    parent_asset_id = Column(UUIDType, ForeignKey("scan_assets.id", ondelete="SET NULL"), nullable=True)
    discovered_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    scan_run = relationship("ScanRun", back_populates="assets")
    network_observations = relationship("NetworkObservation", back_populates="scan_asset", cascade="all, delete-orphan")


class NetworkObservation(Base):
    __tablename__ = "network_observations"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    scan_asset_id = Column(UUIDType, ForeignKey("scan_assets.id", ondelete="CASCADE"), nullable=False)
    method = Column(String(16), nullable=False, default="GET")
    observed_url = Column(Text, nullable=False)
    redirect_chain = Column(JSONType, nullable=False, default=list)
    final_status_code = Column(Integer, nullable=True)
    final_redirect_url = Column(Text, nullable=True)
    response_time_ms = Column(BigInteger, nullable=True)
    tls_version = Column(String(20), nullable=True)
    tls_cipher_suite = Column(String(100), nullable=True)
    sanitized_headers = Column(JSONType, nullable=False, default=dict)
    observed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    scan_asset = relationship("ScanAsset", back_populates="network_observations")
