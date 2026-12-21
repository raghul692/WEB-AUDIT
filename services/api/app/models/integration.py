from sqlalchemy import String, Column, DateTime, func, ForeignKey, Integer, Text
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JSONType


class Integration(Base):
    __tablename__ = "integrations"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    provider = Column(String(50), nullable=False)
    status = Column(String(30), nullable=False, default="connected")
    external_account_ref = Column(String(255), nullable=True)
    scopes = Column(JSONType, nullable=False, default=list)
    created_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    workspace = relationship("Workspace", back_populates="integrations")
    credentials = relationship("IntegrationCredential", back_populates="integration", cascade="all, delete-orphan")
    repositories = relationship("RepositoryLink", back_populates="integration", cascade="all, delete-orphan")


class IntegrationCredential(Base):
    __tablename__ = "integration_credentials"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    integration_id = Column(UUIDType, ForeignKey("integrations.id", ondelete="CASCADE"), nullable=False)
    secret_manager_ref = Column(String(500), nullable=False)
    key_version = Column(Integer, nullable=False, default=1)
    secret_preview = Column(String(16), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    last_rotated_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    integration = relationship("Integration", back_populates="credentials")


class RepositoryLink(Base):
    __tablename__ = "repository_links"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    integration_id = Column(UUIDType, ForeignKey("integrations.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(UUIDType, ForeignKey("projects.id", ondelete="SET NULL"), nullable=True)
    owner_repo = Column(String(255), nullable=False)
    default_branch = Column(String(120), nullable=False, default="main")
    last_commit_sha = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    integration = relationship("Integration", back_populates="repositories")


class ApiSpecification(Base):
    __tablename__ = "api_specifications"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    source_type = Column(String(30), nullable=False, default="upload")
    storage_key = Column(String(500), nullable=False, default="")
    spec_version = Column(String(30), nullable=False, default="3.1.0")
    digest = Column(String(64), nullable=False)
    spec_content = Column(JSONType, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DatabaseConnection(Base):
    __tablename__ = "database_connections"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    engine_type = Column(String(30), nullable=False, default="postgresql")
    host = Column(String(255), nullable=False)
    port = Column(Integer, nullable=False, default=5432)
    database_name = Column(String(120), nullable=False)
    secret_ref = Column(String(500), nullable=False)
    allowed_schemas = Column(JSONType, nullable=False, default=lambda: ["public"])
    last_tested_at = Column(DateTime(timezone=True), nullable=True)
    permission_summary = Column(JSONType, nullable=False, default=dict)
    status = Column(String(30), nullable=False, default="pending")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
