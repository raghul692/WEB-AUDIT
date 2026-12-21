from sqlalchemy import String, Column, DateTime, func, ForeignKey, Boolean, BigInteger
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, ARTIFACT_CONTENT_TYPE_ENUM


class EvidenceArtifact(Base):
    __tablename__ = "evidence_artifacts"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    occurrence_id = Column(UUIDType, ForeignKey("finding_occurrences.id", ondelete="CASCADE"), nullable=False)
    content_type = Column(ARTIFACT_CONTENT_TYPE_ENUM, nullable=False)
    sanitized = Column(Boolean, nullable=False, default=True)
    redaction_state = Column(String(50), nullable=False, default="redacted")
    storage_key = Column(String(500), nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    sha256 = Column(String(64), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    occurrence = relationship("Occurrence", back_populates="evidence_artifacts")
