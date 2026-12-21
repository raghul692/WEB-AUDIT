from sqlalchemy import String, Column, DateTime, func, ForeignKey, Integer, Text, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JOB_STATE_ENUM


class EngineJob(Base):
    __tablename__ = "engine_jobs"
    __table_args__ = (
        UniqueConstraint("scan_run_id", "engine", name="uq_engine_job_scan_run_engine"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    engine = Column(String(100), nullable=False)
    engine_version = Column(String(50), nullable=False, default="1.0.0")
    state = Column(JOB_STATE_ENUM, nullable=False, default="queued")
    attempt_count = Column(Integer, nullable=False, default=0)
    deadline_at = Column(DateTime(timezone=True), nullable=True)
    worker_ref = Column(String(255), nullable=True)
    lease_owner = Column(String(160), nullable=True)
    lease_expires_at = Column(DateTime(timezone=True), nullable=True)
    heartbeat_at = Column(DateTime(timezone=True), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    scan_run = relationship("ScanRun", back_populates="engine_jobs")
