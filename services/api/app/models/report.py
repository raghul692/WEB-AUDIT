from sqlalchemy import String, Column, DateTime, func, ForeignKey, Text, Integer, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (
        UniqueConstraint("scan_run_id", "version", name="uq_report_scan_run_version"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    scan_run_id = Column(UUIDType, ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False)
    format = Column(String(20), nullable=False, default="pdf")
    version = Column(Integer, nullable=False, default=1)
    storage_key = Column(String(500), nullable=False)
    sha256 = Column(String(64), nullable=False, default="")
    status = Column(String(30), nullable=False, default="ready")
    signed_url = Column(Text, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    generated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    scan_run = relationship("ScanRun", back_populates="reports")
    share_links = relationship("ReportShareLink", back_populates="report", cascade="all, delete-orphan")


class ReportShareLink(Base):
    __tablename__ = "report_share_links"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    report_id = Column(UUIDType, ForeignKey("reports.id", ondelete="CASCADE"), nullable=False)
    token_hash = Column(String(255), nullable=False, unique=True)
    passphrase_hash = Column(String(255), nullable=True)
    max_downloads = Column(Integer, nullable=True)
    download_count = Column(Integer, nullable=False, default=0)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_by = Column(UUIDType, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    report = relationship("Report", back_populates="share_links")
