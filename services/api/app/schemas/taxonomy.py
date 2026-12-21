"""Shared Spec v1.1 State Taxonomy Enums (Python 3.10 compatible)."""

from __future__ import annotations

from enum import Enum


class RBACRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    ANALYST = "analyst"
    DEVELOPER = "developer"
    VIEWER = "viewer"


class ScanMode(str, Enum):
    PUBLIC = "public"
    DEEP = "deep"


class ScanState(str, Enum):
    QUEUED = "queued"
    VALIDATING = "validating"
    DISCOVERING = "discovering"
    SCANNING = "scanning"
    NORMALIZING = "normalizing"
    REPORTING = "reporting"
    COMPLETED = "completed"
    COMPLETED_WITH_WARNINGS = "completed_with_warnings"
    FAILED = "failed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"
    REJECTED = "rejected"


class CheckExecutionState(str, Enum):
    PLANNED = "planned"
    RUNNING = "running"
    PASSED = "passed"
    FAILED = "failed"
    SKIPPED = "skipped"
    NOT_APPLICABLE = "not_applicable"
    NOT_TESTED = "not_tested"


class FindingVerificationState(str, Enum):
    CONFIRMED = "confirmed"
    LIKELY = "likely"
    POTENTIAL = "potential"
    NOT_REPRODUCIBLE = "not_reproducible"
    NOT_TESTED = "not_tested"
    NOT_APPLICABLE = "not_applicable"


class FindingSeverity(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    INFORMATIONAL = "informational"


class FindingWorkflowStatus(str, Enum):
    NEW = "new"
    TRIAGED = "triaged"
    ACCEPTED = "accepted"
    IN_PROGRESS = "in_progress"
    FIXED_PENDING_VERIFICATION = "fixed_pending_verification"
    RESOLVED = "resolved"
    ACCEPTED_RISK = "accepted_risk"
    FALSE_POSITIVE = "false_positive"
    REOPENED = "reopened"


class ConfidenceLevel(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class EvidenceSource(str, Enum):
    PUBLIC_OBSERVATION = "public_observation"
    SOURCE_REVIEW = "source_review"
    RUNTIME_AUTHENTICATED = "runtime_authenticated"
    DB_METADATA = "db_metadata"
