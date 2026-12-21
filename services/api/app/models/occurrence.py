from sqlalchemy import String, Column, DateTime, func, ForeignKey, Integer, Text
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JSONType, VERIFICATION_STATUS_ENUM, EVIDENCE_SOURCE_ENUM


class Occurrence(Base):
    __tablename__ = "finding_occurrences"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    finding_id = Column(UUIDType, ForeignKey("findings.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    asset_id = Column(UUIDType, nullable=True)
    target_url = Column(Text, nullable=False)
    location = Column(String(500), nullable=False, default="")
    evidence_ref = Column(String(500), nullable=True)
    evidence_summary = Column(JSONType, nullable=False, default=dict)
    line_number = Column(Integer, nullable=True)
    selector = Column(String(500), nullable=True)
    engine_version = Column(String(50), nullable=False, default="1.0.0")
    evidence_source = Column(EVIDENCE_SOURCE_ENUM, nullable=False, default="public_observation")
    verification = Column(VERIFICATION_STATUS_ENUM, nullable=False, default="not_tested")
    first_seen_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_seen_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    snapshot_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    finding = relationship("Finding", back_populates="occurrences")
    scan_run = relationship("ScanRun", back_populates="occurrences")
    evidence_artifacts = relationship("EvidenceArtifact", back_populates="occurrence", cascade="all, delete-orphan")
