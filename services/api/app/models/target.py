from sqlalchemy import String, Column, DateTime, Integer, func, ForeignKey, Boolean, Text, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, CHALLENGE_TYPE_ENUM


class Target(Base):
    __tablename__ = "targets"
    __table_args__ = (
        UniqueConstraint("project_id", "domain", name="uq_target_project_domain"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(UUIDType, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    domain = Column(String(255), nullable=False)
    url = Column(Text, nullable=False)
    canonical_host = Column(String(255), nullable=False)
    environment = Column(String(50), nullable=False, default="production")
    verified = Column(Boolean, nullable=False, default=False)
    verification_method = Column(CHALLENGE_TYPE_ENUM, nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    verification_expires_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), nullable=False, default="active")
    version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    project = relationship("Project", back_populates="targets")
    domains = relationship("TargetDomain", back_populates="target", cascade="all, delete-orphan")
    ownership_challenges = relationship("OwnershipChallenge", back_populates="target", cascade="all, delete-orphan")
    scope_rules = relationship("ScopeRule", back_populates="target", cascade="all, delete-orphan")
    scan_runs = relationship("ScanRun", back_populates="target", cascade="all, delete-orphan")


class TargetDomain(Base):
    __tablename__ = "target_domains"
    __table_args__ = (
        UniqueConstraint("target_id", "hostname", name="uq_domain_target_hostname"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    hostname = Column(String(255), nullable=False)
    verification_method = Column(CHALLENGE_TYPE_ENUM, nullable=True)
    proof_digest = Column(String(512), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    target = relationship("Target", back_populates="domains")
