from sqlalchemy import String, Column, DateTime, func, ForeignKey
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, CHALLENGE_TYPE_ENUM


class OwnershipChallenge(Base):
    __tablename__ = "ownership_challenges"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    challenge_type = Column(CHALLENGE_TYPE_ENUM, nullable=False)
    token_hash = Column(String(255), nullable=False)
    token_preview = Column(String(16), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    result = Column(String(50), nullable=False, default="pending")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    target = relationship("Target", back_populates="ownership_challenges")
