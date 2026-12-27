from sqlalchemy import String, Column, DateTime, Integer, func
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import JSONType, UUIDType


class Workspace(Base):
    __tablename__ = "workspaces"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    slug = Column(String(100), unique=True, nullable=False)
    plan = Column(String(50), nullable=False, default="free")
    status = Column(String(30), nullable=False, default="active")
    data_region = Column(String(50), nullable=False, default="us-east-1")
    settings = Column(JSONType, nullable=False, default=dict)
    version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    memberships = relationship("Membership", back_populates="workspace", cascade="all, delete-orphan")
    projects = relationship("Project", back_populates="workspace", cascade="all, delete-orphan")
    scan_profiles = relationship("ScanProfile", back_populates="workspace", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="workspace", cascade="all, delete-orphan")
    invitations = relationship("WorkspaceInvitation", back_populates="workspace", cascade="all, delete-orphan")
    api_keys = relationship("WorkspaceApiKey", back_populates="workspace", cascade="all, delete-orphan")
    integrations = relationship("Integration", back_populates="workspace", cascade="all, delete-orphan")
    webhook_endpoints = relationship("WebhookEndpoint", back_populates="workspace", cascade="all, delete-orphan")
