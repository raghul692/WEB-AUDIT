from sqlalchemy import String, Column, DateTime, func, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint("workspace_id", "slug", name="uq_project_workspace_slug"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    slug = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="active")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    workspace = relationship("Workspace", back_populates="projects")
    targets = relationship("Target", back_populates="project", cascade="all, delete-orphan")
    scan_runs = relationship("ScanRun", back_populates="project", cascade="all, delete-orphan")
    findings = relationship("Finding", back_populates="project", cascade="all, delete-orphan")
