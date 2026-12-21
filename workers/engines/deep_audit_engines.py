"""Authorized Deep Audit Engines (pinned Semgrep, OSV/Trivy, OpenAPI 3.x, RO DB Catalog, Cloud/IaC).

Fixes:
- DBCatalogInspector enforces SSRF host validation + discovered role permissions introspection
  with a HARD BLOCK if any write or elevated privilege is detected.
- SemgrepEngine removes `--config auto` (requires pinned local rule pack path + commit SHA).
- DeepAuditEngine marks checks `failed` (never `passed`) when findings exist and normalizes all sources.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from datetime import datetime, timezone
from typing import Any, Dict, List

from workers.base.egress_validator import SSRFError, validate_host
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import build_raw_result, not_tested_finding, redact_evidence, safe_fetch
from workers.engines.cloud_iac_engine import analyze_cloud_config


def evaluate_db_privileges(
    role_flags: Dict[str, bool],
    table_write_grants: List[str],
) -> tuple[bool, List[str]]:
    """Pure policy helper: return (is_read_only_safe, violations)."""
    violations: List[str] = []
    for flag in ("rolsuper", "rolcreatedb", "rolcreaterole", "rolbypassrls"):
        if role_flags.get(flag):
            violations.append(f"elevated_role_flag:{flag}")
    for grant in table_write_grants:
        violations.append(f"write_privilege:{grant}")
    return len(violations) == 0, violations


class SemgrepEngine:
    """Commit-pinned SAST runner using local pinned Semgrep rulesets only (no --config auto)."""

    @staticmethod
    def run(
        repo_path: str | None,
        ruleset_path: str | None = None,
        commit_sha: str | None = None,
    ) -> Dict[str, Any]:
        binary = shutil.which("semgrep")
        if not repo_path or not binary:
            return {"status": "not_tested", "reason": "Semgrep CLI or repository path unavailable", "findings": []}
        if not commit_sha or len(commit_sha) < 7:
            return {"status": "not_tested", "reason": "Pinned commit SHA required before SAST execution", "findings": []}
        if not ruleset_path or not os.path.exists(ruleset_path):
            return {
                "status": "not_tested",
                "reason": "Pinned local Semgrep ruleset missing (--config auto is disabled by policy)",
                "findings": [],
            }
        proc = subprocess.run(
            [binary, "--config", ruleset_path, "--json", "--quiet", "--metrics=off", repo_path],
            capture_output=True, text=True, timeout=120, check=False,
        )
        if proc.returncode not in (0, 1):
            return {"status": "failed", "reason": proc.stderr[:300], "findings": []}
        try:
            payload = json.loads(proc.stdout or "{}")
        except json.JSONDecodeError:
            return {"status": "failed", "reason": "Invalid Semgrep JSON", "findings": []}
        return {"status": "completed", "commit_sha": commit_sha, "findings": payload.get("results", [])[:50]}


class OSVTrivyEngine:
    """Dependency & IaC scanner normalizing OSV-Scanner and Trivy JSON outputs."""

    @staticmethod
    def _parse_osv(raw_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        vulns: List[Dict[str, Any]] = []
        for res in raw_json.get("results", []) or []:
            for pkg in res.get("packages", []) or []:
                pkg_name = (pkg.get("package") or {}).get("name", "package")
                for v in pkg.get("vulnerabilities", []) or []:
                    vulns.append(
                        {
                            "tool": "osv-scanner",
                            "id": str(v.get("id", "OSV-UNKNOWN")),
                            "package": pkg_name,
                            "summary": str(v.get("summary") or "Known dependency advisory"),
                            "severity": "high",
                        }
                    )
        return vulns[:50]

    @staticmethod
    def _parse_trivy(raw_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        vulns: List[Dict[str, Any]] = []
        for res in raw_json.get("Results", []) or []:
            target = str(res.get("Target", "artifact"))
            for v in res.get("Vulnerabilities", []) or []:
                sev = str(v.get("Severity", "medium")).lower()
                vulns.append(
                    {
                        "tool": "trivy",
                        "id": str(v.get("VulnerabilityID", "TRIVY-UNKNOWN")),
                        "package": f"{target}:{v.get('PkgName', 'pkg')}",
                        "summary": str(v.get("Title") or "Vulnerable package or IaC artifact"),
                        "severity": sev if sev in ("critical", "high", "medium", "low") else "medium",
                    }
                )
        return vulns[:50]

    @staticmethod
    def run(repo_path: str | None) -> Dict[str, Any]:
        osv_bin = shutil.which("osv-scanner")
        trivy_bin = shutil.which("trivy")
        if not repo_path or (not osv_bin and not trivy_bin):
            return {
                "status": "not_tested",
                "reason": "OSV-Scanner/Trivy binary or repository path unavailable",
                "findings": [],
            }
        findings: List[Dict[str, Any]] = []
        if osv_bin:
            proc = subprocess.run(
                [osv_bin, "--json", "-r", repo_path], capture_output=True, text=True, timeout=120, check=False
            )
            if proc.stdout.strip():
                try:
                    findings.extend(OSVTrivyEngine._parse_osv(json.loads(proc.stdout)))
                except json.JSONDecodeError:
                    pass
        if trivy_bin:
            proc = subprocess.run(
                [trivy_bin, "fs", "--format", "json", "--quiet", repo_path],
                capture_output=True, text=True, timeout=120, check=False,
            )
            if proc.stdout.strip():
                try:
                    findings.extend(OSVTrivyEngine._parse_trivy(json.loads(proc.stdout)))
                except json.JSONDecodeError:
                    pass
        return {"status": "completed", "findings": findings}


class OpenAPIEngine:
    """Contract and unauthenticated access check against OpenAPI 3.0–3.2.1 specs."""

    @staticmethod
    async def run(spec_doc: Dict[str, Any] | None, target_url: str, config: EngineConfig) -> Dict[str, Any]:
        if not spec_doc or not spec_doc.get("paths"):
            return {"status": "not_tested", "reason": "No OpenAPI specification attached", "endpoints_checked": 0, "issues": []}
        issues: List[Dict[str, Any]] = []
        inventory: List[Dict[str, Any]] = []
        checked = 0
        for path, ops in list(spec_doc.get("paths", {}).items())[:50]:
            if not isinstance(ops, dict):
                continue
            for method, op in ops.items():
                m_upper = method.upper()
                if m_upper not in ("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"):
                    continue
                if not isinstance(op, dict):
                    continue
                requires_auth = bool(op.get("security") or spec_doc.get("security"))
                inventory.append({"method": m_upper, "path": path, "auth_required": requires_auth})
                if m_upper in ("GET", "HEAD") and requires_auth and checked < 20:
                    checked += 1
                    try:
                        resp = await safe_fetch(target_url.rstrip("/") + path, config)
                        if resp.status_code == 200:
                            issues.append(
                                {
                                    "method": m_upper,
                                    "path": path,
                                    "status_code": 200,
                                    "issue": "Auth-required endpoint returned 200 without credentials",
                                }
                            )
                    except Exception:
                        continue
        return {
            "status": "completed",
            "spec_version": str(spec_doc.get("openapi") or spec_doc.get("swagger") or ""),
            "inventory": inventory,
            "endpoints_checked": checked,
            "issues": issues,
        }


class DBCatalogInspector:
    """Read-only database role grant and PostgreSQL RLS policy inspector (hard-blocks write privileges)."""

    @staticmethod
    async def run(db_conn_info: Dict[str, Any] | None) -> Dict[str, Any]:
        if not db_conn_info or not db_conn_info.get("dsn"):
            return {"status": "not_tested", "reason": "No authorized read-only database connector configured", "issues": []}

        host = db_conn_info.get("host")
        if host:
            try:
                validate_host(str(host), resolve_external=True)
            except SSRFError as exc:
                return {"status": "failed", "reason": f"DB host blocked by SSRF policy: {exc}", "issues": []}

        try:
            import asyncpg

            conn = await asyncpg.connect(db_conn_info["dsn"], timeout=5)
            try:
                role_row = await conn.fetchrow(
                    "SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname = current_user"
                )
                role_flags = dict(role_row) if role_row else {}
                allowed_schemas = db_conn_info.get("allowed_schemas", ["public"])
                grant_rows = await conn.fetch(
                    """
                    SELECT table_schema || '.' || table_name || ':' || privilege_type AS grant_desc
                    FROM information_schema.role_table_grants
                    WHERE grantee = current_user
                      AND table_schema = ANY($1::text[])
                      AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
                    LIMIT 50
                    """,
                    allowed_schemas,
                )
                write_grants = [r["grant_desc"] for r in grant_rows]
                is_safe, violations = evaluate_db_privileges(role_flags, write_grants)
                if not is_safe:
                    return {
                        "status": "rejected_write_privilege",
                        "reason": "Database connector hard-blocked: unexpected write or elevated privileges detected",
                        "violations": violations,
                        "issues": [],
                    }

                rows = await conn.fetch(
                    "SELECT schemaname, tablename, rowsecurity FROM pg_tables WHERE schemaname = ANY($1::text[])",
                    allowed_schemas,
                )
                no_rls = [f"{r['schemaname']}.{r['tablename']}" for r in rows if not r["rowsecurity"]]
            finally:
                await conn.close()
            return {
                "status": "completed",
                "tables_checked": len(rows),
                "tables_without_rls": no_rls,
                "permissions_verified_read_only": True,
            }
        except Exception as exc:
            return {"status": "not_tested", "reason": f"DB catalog inspection unavailable: {type(exc).__name__}", "issues": []}


def _check_state_for_result(status: str, has_findings: bool) -> str:
    if status == "completed":
        return "failed" if has_findings else "passed"
    if status == "rejected_write_privilege":
        return "failed"
    return "not_tested"


class DeepAuditEngine(EngineAdapter):
    """Composite Deep Audit adapter; strictly gated to mode == 'deep' with verified credentials."""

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
            estimated_pages=1,
            estimated_duration_seconds=120,
            work_items=[target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ctx = self.config.integration_context or {}
        if self.config.mode != "deep" or not ctx.get("verified_credentials"):
            reason = "Deep audit skipped/not_tested: requires mode='deep' and verified integration credentials"
            checks = [
                CheckResult("DEEP-SAST", "security", "not_tested", reason),
                CheckResult("DEEP-DEPS", "security", "not_tested", reason),
                CheckResult("DEEP-API", "api", "not_tested", reason),
                CheckResult("DEEP-DB", "security", "not_tested", reason),
                CheckResult("DEEP-IAC", "security", "not_tested", reason),
            ]
            return build_raw_result(self.engine_name, plan.target_url, "not_tested", {"reason": reason}, [reason], started_at, checks)

        sast = SemgrepEngine.run(ctx.get("repo_path"), ctx.get("semgrep_ruleset_path"), ctx.get("commit_sha"))
        deps = OSVTrivyEngine.run(ctx.get("repo_path"))
        api_res = await OpenAPIEngine.run(ctx.get("openapi_spec"), plan.target_url, self.config)
        db_res = await DBCatalogInspector.run(ctx.get("db_connection"))
        iac_res = analyze_cloud_config(ctx.get("cloud_config"))

        checks = [
            CheckResult("DEEP-SAST", "security", _check_state_for_result(sast["status"], bool(sast.get("findings"))), sast.get("reason")),
            CheckResult("DEEP-DEPS", "security", _check_state_for_result(deps["status"], bool(deps.get("findings"))), deps.get("reason")),
            CheckResult("DEEP-API", "api", _check_state_for_result(api_res["status"], bool(api_res.get("issues"))), api_res.get("reason")),
            CheckResult(
                "DEEP-DB",
                "security",
                _check_state_for_result(db_res["status"], bool(db_res.get("tables_without_rls") or db_res.get("violations"))),
                db_res.get("reason"),
            ),
            CheckResult("DEEP-IAC", "security", _check_state_for_result(iac_res["status"], bool(iac_res.get("issues"))), iac_res.get("reason")),
        ]
        data = {"sast": sast, "dependencies": deps, "openapi": api_res, "database": db_res, "iac": iac_res}
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Deep audit requires mode='deep' and verified integration credentials"
            return [not_tested_finding(self.engine_name, "DEEP-000", "api", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        data = raw.data or {}

        for item in (data.get("sast") or {}).get("findings", []):
            rule_id = str(item.get("check_id", "DEEP-SAST-001"))[:90]
            loc = f"{item.get('path', 'repo')}:{((item.get('start') or {}).get('line', 0))}"
            findings.append(
                Finding(
                    engine=self.engine_name, rule_id=rule_id, rule_version="1.0.0",
                    severity="high", confidence="medium", verification="likely",
                    title=f"SAST match: {rule_id}"[:250],
                    description=str((item.get("extra") or {}).get("message") or "Static analysis rule triggered."),
                    recommendation="Review code location in pinned commit and remediate before next scan.",
                    target_url=raw.target_url, evidence=redact_evidence({"location": loc, "evidence_source": "source_review"}),
                    coverage_completed=True, category="security", affected_asset=loc,
                    location_pointer=f"sast:{loc}", confidence_rationale="Semgrep pinned ruleset match (source_review).",
                )
            )

        for dep in (data.get("dependencies") or {}).get("findings", []):
            findings.append(
                Finding(
                    engine=self.engine_name, rule_id=f"DEEP-DEP-{dep['id']}"[:90], rule_version="1.0.0",
                    severity=dep.get("severity", "high"), confidence="high", verification="confirmed",
                    title=f"Vulnerable dependency {dep.get('package')}: {dep['id']}"[:250],
                    description=dep.get("summary", "Known vulnerability advisory."),
                    recommendation="Upgrade affected dependency to a patched version and re-run lockfile scan.",
                    target_url=raw.target_url, evidence=redact_evidence({**dep, "evidence_source": "source_review"}),
                    coverage_completed=True, category="security", affected_asset=str(dep.get("package", "dependency")),
                    location_pointer=f"dep:{dep.get('package', 'pkg')}", confidence_rationale=f"Matched by {dep.get('tool')}.",
                )
            )

        for issue in (data.get("openapi") or {}).get("issues", []):
            findings.append(
                Finding(
                    engine=self.engine_name, rule_id="DEEP-API-001", rule_version="1.0.0",
                    severity="high", confidence="high", verification="confirmed",
                    title="API endpoint accessible without authentication",
                    description=f"{issue['path']} returned HTTP 200 without credentials despite OpenAPI security requirement.",
                    recommendation="Enforce authentication middleware on all protected OpenAPI routes.",
                    target_url=raw.target_url, evidence=redact_evidence({**issue, "evidence_source": "runtime_authenticated"}),
                    coverage_completed=True, category="api", affected_asset=issue["path"],
                    location_pointer=f"openapi:{issue['path']}", confidence_rationale="Directly tested against supplied OpenAPI spec.",
                )
            )

        db_data = data.get("database") or {}
        if db_data.get("status") == "rejected_write_privilege":
            findings.append(
                Finding(
                    engine=self.engine_name, rule_id="DEEP-DB-WRITE-BLOCK", rule_version="1.0.0",
                    severity="critical", confidence="high", verification="confirmed",
                    title="Database connector credentials hold excessive write/elevated privileges",
                    description="Inspector refused connection: credentials MUST be strictly read-only catalog access.",
                    recommendation="Provision a dedicated NOLOGIN/read-only metadata role without INSERT/UPDATE/DELETE/SUPERUSER.",
                    target_url=raw.target_url, evidence=redact_evidence({"violations": db_data.get("violations", []), "evidence_source": "db_metadata"}),
                    coverage_completed=True, category="security", affected_asset="database_role",
                    location_pointer="information_schema.role_table_grants", confidence_rationale="Introspected live role privileges.",
                )
            )

        no_rls = db_data.get("tables_without_rls", [])
        if no_rls:
            findings.append(
                Finding(
                    engine=self.engine_name, rule_id="DEEP-DB-001", rule_version="1.0.0",
                    severity="high", confidence="high", verification="confirmed",
                    title="Database tables missing Row-Level Security (RLS)",
                    description=f"Tables lacking PostgreSQL RLS: {', '.join(no_rls[:10])}.",
                    recommendation="Enable ROW LEVEL SECURITY and add tenant-scoped policies.",
                    target_url=raw.target_url, evidence=redact_evidence({"tables_without_rls": no_rls, "evidence_source": "db_metadata"}),
                    coverage_completed=True, category="security", affected_asset="database_catalog",
                    location_pointer="pg_tables:rowsecurity", confidence_rationale="Queried pg_tables catalog via read-only connector.",
                )
            )

        for iac in (data.get("iac") or {}).get("issues", []):
            findings.append(
                Finding(
                    engine=self.engine_name, rule_id=iac["rule_id"], rule_version="1.0.0",
                    severity=iac["severity"], confidence="high", verification="confirmed",
                    title=iac["title"],
                    description="Static finding from uploaded Cloud/IaC configuration export.",
                    recommendation="Harden IAM, encryption, and public-access controls.",
                    target_url=raw.target_url, evidence=redact_evidence({**iac, "evidence_source": "source_review"}),
                    coverage_completed=True, category="security", affected_asset=iac["resource"],
                    location_pointer=f"iac:{iac['resource']}", confidence_rationale="Deterministic IaC policy rule.",
                )
            )

        return findings
