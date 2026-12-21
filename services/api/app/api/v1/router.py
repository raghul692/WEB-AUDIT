"""Versioned API v1 Router Registry."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.audit_logs import router as audit_logs_router
from app.api.v1.auth import router as auth_router
from app.api.v1.billing import router as billing_router
from app.api.v1.brand_profiles import router as brand_profiles_router
from app.api.v1.ci_gates import router as ci_gates_router
from app.api.v1.deep_connectors import router as deep_connectors_router
from app.api.v1.deletion import router as deletion_router
from app.api.v1.evidence import router as evidence_router
from app.api.v1.findings import router as findings_router
from app.api.v1.integrations import router as integrations_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.ops import router as ops_router
from app.api.v1.projects import router as projects_router
from app.api.v1.remediation import router as remediation_router
from app.api.v1.reports import router as reports_router
from app.api.v1.scans import router as scans_router
from app.api.v1.schedules import router as schedules_router
from app.api.v1.targets import router as targets_router
from app.api.v1.verification import router as verification_router
from app.api.v1.webhooks import router as webhooks_router
from app.api.v1.workspaces import router as workspaces_router

router = APIRouter()

router.include_router(auth_router, prefix="/auth", tags=["auth"])
router.include_router(workspaces_router, prefix="/workspaces", tags=["workspaces"])
router.include_router(deletion_router, prefix="/workspaces", tags=["deletion"])
router.include_router(projects_router, prefix="/projects", tags=["projects"])
router.include_router(targets_router, prefix="/targets", tags=["targets"])
router.include_router(deep_connectors_router, tags=["deep-connectors"])
router.include_router(verification_router, prefix="/verification", tags=["verification"])
router.include_router(scans_router, prefix="/scans", tags=["scans"])
router.include_router(findings_router, prefix="/findings", tags=["findings"])
router.include_router(remediation_router, prefix="/remediation", tags=["remediation"])
router.include_router(evidence_router, prefix="/evidence", tags=["evidence"])
router.include_router(reports_router, prefix="/reports", tags=["reports"])
router.include_router(brand_profiles_router, prefix="/brand-profiles", tags=["brand-profiles"])
router.include_router(integrations_router, prefix="/integrations", tags=["integrations"])
router.include_router(webhooks_router, prefix="/webhooks", tags=["webhooks"])
router.include_router(schedules_router, prefix="/schedules", tags=["schedules"])
router.include_router(ci_gates_router, prefix="/ci-gates", tags=["ci-gates"])
router.include_router(billing_router, prefix="/billing", tags=["billing"])
router.include_router(audit_logs_router, prefix="/audit-logs", tags=["audit-logs"])
router.include_router(notifications_router, prefix="/notifications", tags=["notifications"])
router.include_router(ops_router, prefix="/ops", tags=["ops"])
