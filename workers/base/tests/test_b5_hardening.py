"""Batch B5 hardening tests: sanitizer secrets + metadata allowlist, DB write block, IaC & deep audit."""

from __future__ import annotations

import pytest

from workers.base.engine_adapter import EngineConfig
from workers.base.sanitizer import EvidenceSanitizer
from workers.engines.cloud_iac_engine import CloudIaCEngine, analyze_cloud_config
from workers.engines.deep_audit_engines import (
    DeepAuditEngine,
    OSVTrivyEngine,
    SemgrepEngine,
    evaluate_db_privileges,
)


def test_sanitizer_redacts_modern_secrets_and_preserves_metadata_keys():
    s = EvidenceSanitizer(strict_mode=True)
    raw = (
        "ghp_abcdefghijklmnopqrstuvwxyz012345 "
        "sk_live_abcdefghijklmnopqrstuv "
        "xoxb-1234567890-abcdef "
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature1234567 "
        "postgresql://admin:superpw@db.internal:5432/prod "
        "-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----"
    )
    out = s.sanitize(raw.encode("utf-8")).data.decode("utf-8")
    assert "ghp_" not in out
    assert "sk_live_" not in out
    assert "xoxb-" not in out
    assert "superpw" not in out
    assert "MIIE" not in out
    assert "eyJhbGciOiJIUzI1NiJ9" not in out

    redacted = s.redact_json(
        {
            "storage_key": "workspaces/abc/evidence.json",
            "idempotency_key": "idem-123",
            "key_version": 2,
            "api_key": "SHOULD_BE_REDACTED",
            "password": "NOPE",
        }
    )
    assert redacted["storage_key"] == "workspaces/abc/evidence.json"
    assert redacted["idempotency_key"] == "idem-123"
    assert redacted["key_version"] == 2
    assert redacted["api_key"] == "[REDACTED]"
    assert redacted["password"] == "[REDACTED]"


def test_db_privilege_hard_block():
    safe, violations = evaluate_db_privileges(
        {"rolsuper": False, "rolcreatedb": False, "rolcreaterole": False, "rolbypassrls": False},
        [],
    )
    assert safe is True
    assert violations == []

    unsafe, violations = evaluate_db_privileges(
        {"rolsuper": True, "rolbypassrls": True},
        ["public.users:INSERT"],
    )
    assert unsafe is False
    assert "elevated_role_flag:rolsuper" in violations
    assert "elevated_role_flag:rolbypassrls" in violations
    assert "write_privilege:public.users:INSERT" in violations


def test_semgrep_requires_commit_sha_and_pinned_ruleset():
    res = SemgrepEngine.run(repo_path=".", ruleset_path=None, commit_sha=None)
    assert res["status"] == "not_tested"


def test_osv_trivy_and_cloud_iac_normalization():
    osv_items = OSVTrivyEngine._parse_osv(
        {"results": [{"packages": [{"package": {"name": "urllib3"}, "vulnerabilities": [{"id": "GHSA-1234", "summary": "Advis"}]}]}]}
    )
    assert len(osv_items) == 1 and osv_items[0]["id"] == "GHSA-1234"

    iac = analyze_cloud_config(
        {
            "buckets": [{"name": "public-logs", "public_access": True, "encryption_enabled": False}],
            "iam_statements": [{"Sid": "Wild", "Effect": "Allow", "Action": "*", "Resource": "*"}],
            "security_group_ingress": [{"cidr": "0.0.0.0/0", "port": 5432}],
        }
    )
    assert len(iac["issues"]) == 4


@pytest.mark.asyncio
async def test_deep_audit_engine_marks_findings_failed_not_passed():
    cfg = EngineConfig(
        engine="deep_audit",
        mode="deep",
        integration_context={
            "verified_credentials": True,
            "cloud_config": {"buckets": [{"name": "open-b", "public_access": True}]},
        },
    )
    engine = DeepAuditEngine(cfg)
    plan = await engine.plan("https://example.com", [])
    raw = await engine.execute(plan)
    iac_check = [c for c in raw.checks if c.rule_id == "DEEP-IAC"][0]
    assert iac_check.state == "failed"  # NEVER passed when issues exist!
    findings = await engine.normalize(raw)
    assert any(f.rule_id == "CLOUD-IAC-001" for f in findings)

    # CloudIaCEngine refuses public mode honestly
    pub_iac = CloudIaCEngine(EngineConfig(engine="cloud_iac", mode="public"))
    pub_raw = await pub_iac.execute(await pub_iac.plan("https://example.com", []))
    assert pub_raw.status == "not_tested"
