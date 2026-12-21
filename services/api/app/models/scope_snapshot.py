from sqlalchemy import String, Column, DateTime, func, ForeignKey, Integer
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JSONType


class ScopeSnapshot(Base):
    __tablename__ = "scope_snapshots"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False, unique=True)
    target_id = Column(UUIDType, ForeignKey("targets.id", ondelete="CASCADE"), nullable=False)
    snapshot_data = Column(JSONType, nullable=False, default=dict)
    scope_hash = Column(String(64), nullable=False, default="")
    rule_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    scan_run = relationship("ScanRun")
    target = relationship("Target")
