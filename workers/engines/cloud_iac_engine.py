"""Bounded Cloud & IaC Export Analyzer (read-only JSON/YAML config inspection)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import build_raw_result, redact_evidence


def analyze_cloud_config(payload: Dict[str, Any] | None) -> Dict[str, Any]:
    """Inspect exported IaC/cloud JSON policies without executing cloud calls."""
    if not payload:
        return {"status": "not_tested", "reason": "No cloud/IaC export attached", "issues": []}

    issues: List[Dict[str, Any]] = []
    for bucket in payload.get("buckets", []) or []:
        if bucket.get("public_access") is True or bucket.get("acl") in ("public-read", "public-read-write"):
            issues.append(
                {
                    "rule_id": "CLOUD-IAC-001",
                    "severity": "high",
                    "title": f"Object storage bucket allows public access: {bucket.get('name', 'unnamed')}",
                    "resource": str(bucket.get("name", "bucket")),
                }
            )
        if bucket.get("encryption_enabled") is False:
            issues.append(
                {
                    "rule_id": "CLOUD-IAC-002",
                    "severity": "medium",
                    "title": f"Object storage bucket missing encryption at rest: {bucket.get('name', 'unnamed')}",
                    "resource": str(bucket.get("name", "bucket")),
                }
            )

    for stmt in payload.get("iam_statements", []) or []:
        if stmt.get("Effect") == "Allow" and stmt.get("Action") == "*" and stmt.get("Resource") == "*":
            issues.append(
                {
                    "rule_id": "CLOUD-IAC-003",
                    "severity": "critical",
                    "title": "IAM policy grants wildcard Action '*' on Resource '*'",
                    "resource": str(stmt.get("Sid", "iam_statement")),
                }
            )

    for rule in payload.get("security_group_ingress", []) or []:
        if rule.get("cidr") in ("0.0.0.0/0", "::/0") and rule.get("port") in (22, 3389, 5432, 3306, 6379):
            issues.append(
                {
                    "rule_id": "CLOUD-IAC-004",
                    "severity": "high",
                    "title": f"Admin/DB port {rule.get('port')} exposed to {rule.get('cidr')}",
                    "resource": f"sg_port:{rule.get('port')}",
                }
            )

    return {"status": "completed", "issues": issues}


class CloudIaCEngine(EngineAdapter):
    """Static Cloud/IaC export adapter (evidence_source='source_review')."""

    def __init__(self, config: EngineConfig):
        super().__init__(config)

    async def validate_config(self, config: Dict[str, Any]) -> bool:
        return True

    async def plan(self, target_url: str, scope_patterns: List[str]) -> Plan:
        return Plan(
            engine=self.engine_name,
            target_url=target_url,
            scope_patterns=scope_patterns,
            config=self.config,
            estimated_pages=0,
            estimated_duration_seconds=10,
            work_items=["iac_export"],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started = datetime.now(timezone.utc)
        ctx = self.config.integration_context or {}
        if self.config.mode != "deep":
            reason = "Cloud/IaC inspection requires authorized deep audit mode"
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested", {"reason": reason}, [reason], started,
                [CheckResult("CLOUD-IAC", "security", "not_tested", reason)],
            )
        result = analyze_cloud_config(ctx.get("cloud_config"))
        state = ("failed" if result["issues"] else "passed") if result["status"] == "completed" else "not_tested"
        checks = [CheckResult("CLOUD-IAC", "security", state, result.get("reason"))]
        return build_raw_result(self.engine_name, plan.target_url, result["status"], result, [], started, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            return []
        findings: List[Finding] = []
        for issue in (raw.data or {}).get("issues", []):
            findings.append(
                Finding(
                    engine=self.engine_name,
                    rule_id=issue["rule_id"],
                    rule_version="1.0.0",
                    severity=issue["severity"],
                    confidence="high",
                    verification="confirmed",
                    title=issue["title"],
                    description="Observed in exported IaC/cloud configuration (static source_review evidence).",
                    recommendation="Restrict access, enable encryption, and apply least-privilege IAM policies.",
                    target_url=raw.target_url,
                    evidence=redact_evidence({**issue, "evidence_source": "source_review"}),
                    coverage_completed=True,
                    category="security",
                    affected_asset=issue["resource"],
                    location_pointer=f"iac:{issue['resource']}",
                    confidence_rationale="Deterministic check against uploaded IaC export.",
                )
            )
        return findings
