from sqlalchemy import String, Column, DateTime, func, ForeignKey, Boolean, Integer, Text
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType


class ScopeRule(Base):
    __tablename__ = "scope_rules"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    rule_type = Column(String(50), nullable=False, default="path")
    pattern = Column(String(500), nullable=False)
    is_include = Column(Boolean, nullable=False, default=True)
    priority = Column(Integer, nullable=False, default=100)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    target = relationship("Target", back_populates="scope_rules")
