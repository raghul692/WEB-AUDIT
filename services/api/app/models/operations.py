from sqlalchemy import String, Column, DateTime, func, ForeignKey, Integer, Text, Boolean, UniqueConstraint
from sqlalchemy.orm import relationship
import uuid
from app.db.base import Base
from app.models.types import UUIDType, JSONType


class WebhookEndpoint(Base):
    __tablename__ = "webhook_endpoints"
    __table_args__ = (
        UniqueConstraint("workspace_id", "url", name="uq_webhook_url_unique"),
    )

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    url = Column(String(500), nullable=False)
    secret_ref = Column(String(500), nullable=True)
    secret_hash = Column(String(255), nullable=True)
    encrypted_secret = Column(Text, nullable=True)
    event_types = Column(JSONType, nullable=False, default=list)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_verified_at = Column(DateTime(timezone=True), nullable=True)

    workspace = relationship("Workspace", back_populates="webhook_endpoints")
    deliveries = relationship("WebhookDelivery", back_populates="endpoint", cascade="all, delete-orphan")


class WebhookDelivery(Base):
    __tablename__ = "webhook_deliveries"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    webhook_endpoint_id = Column(UUIDType, ForeignKey("webhook_endpoints.id", ondelete="CASCADE"), nullable=False)
    event_id = Column(UUIDType, nullable=False, default=uuid.uuid4)
    event_type = Column(String(100), nullable=False)
    payload_hash = Column(String(64), nullable=False)
    status = Column(String(50), nullable=False, default="pending")
    response_code = Column(Integer, nullable=True)
    response_body = Column(Text, nullable=True)
    attempt_number = Column(Integer, nullable=False, default=1)
    next_retry_at = Column(DateTime(timezone=True), nullable=True)
    tried_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    endpoint = relationship("WebhookEndpoint", back_populates="deliveries")


class UsageRecord(Base):
    __tablename__ = "usage_records"

    id = Column(UUIDType, primary_key=True, default=uuid.uuid4)
    workspace_id = Column(UUIDType, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    resource_type = Column(String(50), nullable=False)
    resource_id = Column(UUIDType, nullable=True)
    amount = Column(Integer, nullable=False, default=1)
    unit = Column(String(50), nullable=False, default="count")
    period = Column(String(30), nullable=False, default="monthly")
    consumed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    usage_metadata = Column("metadata", JSONType, nullable=False, default=dict)
