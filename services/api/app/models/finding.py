from sqlalchemy import String, Column, DateTime, func, ForeignKey, Boolean, Text, Integer, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import (
    UUIDType,
    JSONType,
    SEVERITY_LEVEL_ENUM,
    CONFIDENCE_LEVEL_ENUM,
    VERIFICATION_STATUS_ENUM,
    WORKFLOW_STATUS_ENUM,
    EVIDENCE_SOURCE_ENUM,
)


class Finding(Base):
    __tablename__ = "findings"
    __table_args__ = (
        UniqueConstraint("workspace_id", "fingerprint", name="uq_finding_workspace_fingerprint"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(UUIDType, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    latest_scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="SET NULL"), nullable=True)
    engine = Column(String(100), nullable=False)
    rule_id = Column(String(100), nullable=False)
    rule_version = Column(String(50), nullable=False)
    category = Column(String(50), nullable=False, default="security")
    severity = Column(SEVERITY_LEVEL_ENUM, nullable=False)
    original_severity = Column(SEVERITY_LEVEL_ENUM, nullable=False)
    severity_override_reason = Column(Text, nullable=True)
    confidence = Column(CONFIDENCE_LEVEL_ENUM, nullable=False, default="medium")
    confidence_rationale = Column(Text, nullable=True)
    verification = Column(VERIFICATION_STATUS_ENUM, nullable=False, default="not_tested")
    status = Column(WORKFLOW_STATUS_ENUM, nullable=False, default="new")
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    recommendation = Column(Text, nullable=True)
    remediation_guidance = Column(JSONType, nullable=True)
    ai_advisory = Column(JSONType, nullable=True)
    affected_asset = Column(Text, nullable=False, default="")
    location_pointer = Column(String(500), nullable=False, default="")
    evidence_source = Column(EVIDENCE_SOURCE_ENUM, nullable=False, default="public_observation")
    git_link = Column(String(500), nullable=True)
    assignee_user_id = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    due_at = Column(DateTime(timezone=True), nullable=True)
    accepted_risk_expires_at = Column(DateTime(timezone=True), nullable=True)
    accepted_risk_rationale = Column(Text, nullable=True)
    false_positive_reason = Column(Text, nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolved_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    coverage_completed = Column(Boolean, nullable=False, default=False)
    fingerprint = Column(String(64), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    first_seen_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_seen_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    project = relationship("Project", back_populates="findings")
    occurrences = relationship("Occurrence", back_populates="finding", cascade="all, delete-orphan")
    status_history = relationship("FindingStatusHistory", back_populates="finding", cascade="all, delete-orphan")
    comments = relationship("FindingComment", back_populates="finding", cascade="all, delete-orphan")


class FindingStatusHistory(Base):
    __tablename__ = "finding_status_history"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    finding_id = Column(UUIDType, ForeignKey("findings.id", ondelete="CASCADE"), nullable=False)
    old_status = Column(WORKFLOW_STATUS_ENUM, nullable=False)
    new_status = Column(WORKFLOW_STATUS_ENUM, nullable=False)
    old_severity = Column(SEVERITY_LEVEL_ENUM, nullable=True)
    new_severity = Column(SEVERITY_LEVEL_ENUM, nullable=True)
    changed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    changed_by = Column(UUIDType, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    rationale = Column(Text, nullable=True)

    finding = relationship("Finding", back_populates="status_history")


class FindingComment(Base):
    __tablename__ = "finding_comments"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    finding_id = Column(UUIDType, ForeignKey("findings.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUIDType, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    comment = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    parent_comment_id = Column(UUIDType, ForeignKey("finding_comments.id", ondelete="CASCADE"), nullable=True)
    thread_level = Column(Integer, nullable=False, default=0)

    finding = relationship("Finding", back_populates="comments")
