from sqlalchemy import Boolean, String, Column, DateTime, func, ForeignKey
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JSONType, SCAN_MODE_ENUM


class ScanProfile(Base):
    __tablename__ = "scan_profiles"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    mode = Column(SCAN_MODE_ENUM, nullable=False, default="public")
    version = Column(String(50), nullable=False, default="1.0.0")
    engines = Column(JSONType, nullable=False, default=list)
    budget_limits = Column(JSONType, nullable=False, default=dict)
    policy = Column(JSONType, nullable=False, default=dict)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    workspace = relationship("Workspace", back_populates="scan_profiles")
