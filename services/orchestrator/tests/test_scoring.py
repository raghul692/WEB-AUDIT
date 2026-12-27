"""Unit tests for IEEE Master Spec Scoring Engine."""

try:
    from services.orchestrator.app.scoring import FORMULA_VERSION, compute_coverage, compute_ieee_scores
except ImportError:
    from app.scoring import FORMULA_VERSION, compute_coverage, compute_ieee_scores  # type: ignore


def test_zero_applicable_checks_returns_not_applicable_never_100():
    checks = [{"category": "frontend_ux", "state": "not_applicable"}]
    cov, status, comp, plan = compute_coverage(checks)
    assert cov is None
    assert status == "not_applicable"
    assert comp == 0
    assert plan == 0

    result = compute_ieee_scores([], checks)
    assert result.formula_version == FORMULA_VERSION
    assert result.coverage_pct is None
    assert result.coverage_status == "not_applicable"
    assert result.overall_score is None
    assert result.categories["frontend_ux"].status == "not_applicable"


def test_not_tested_never_counts_as_completed_or_pass():
    checks = [
        {"category": "security", "state": "passed"},
        {"category": "security", "state": "not_tested"},
        {"category": "security", "state": "failed"},
    ]
    cov, status, comp, plan = compute_coverage(checks)
    assert status == "measured"
    assert comp == 2
    assert plan == 3
    assert cov == 66.67


def test_exact_eq1_risk_burden_calculation():
    checks = [{"category": "security", "state": "failed"}]
    findings = [
        {
            "category": "security",
            "severity": "critical",   # w = 10.0
            "confidence": "high",     # c = 1.0
            "verification": "confirmed",  # v = 1.0
        }
    ]
    # B_security = 25.0 => S_security = 100 * (1 - 10/25) = 60.0
    result = compute_ieee_scores(findings, checks)
    sec = result.categories["security"]
    assert sec.status == "scored"
    assert sec.burden == 10.0
    assert sec.score == 60.0
    assert result.overall_score == 60.0


def test_not_tested_finding_adds_zero_burden():
    checks = [{"category": "security", "state": "not_tested"}]
    findings = [
        {
            "category": "security",
            "severity": "critical",
            "confidence": "high",
            "verification": "not_tested",
        }
    ]
    result = compute_ieee_scores(findings, checks)
    assert result.categories["security"].burden == 0.0
    assert result.categories["security"].status == "insufficient_evidence"


def test_broken_tls_and_majority_untested_gates_overall_score():
    """Expired/self-signed TLS preventing page load must never produce an inflated passing score."""
    checks = [
        {"category": "security", "state": "failed"},   # TLS-003
        {"category": "security", "state": "not_tested"},  # HDR-000
        {"category": "security", "state": "not_tested"},  # BCK-000
        {"category": "seo", "state": "not_tested"},
        {"category": "accessibility", "state": "not_tested"},
        {"category": "performance", "state": "not_tested"},
        {"category": "reliability", "state": "not_tested"},
        {"category": "privacy", "state": "not_tested"},
        {"category": "frontend_ux", "state": "not_tested"},
    ]
    findings = [
        {
            "rule_id": "TLS-003",
            "category": "security",
            "severity": "critical",
            "confidence": "high",
            "verification": "confirmed",
        }
    ]
    result = compute_ieee_scores(findings, checks)
    assert result.coverage_pct is not None and result.coverage_pct < 50.0
    assert result.categories["seo"].status == "insufficient_evidence"
    assert result.categories["seo"].score is None
    assert result.overall_score is None


def test_majority_untested_checks_gates_overall_score():
    """When fewer than 50% of applicable checks complete, overall_score must be gated to None."""
    checks = [
        {"category": "security", "state": "passed"},
        {"category": "seo", "state": "not_tested"},
        {"category": "accessibility", "state": "not_tested"},
        {"category": "performance", "state": "not_tested"},
    ]
    result = compute_ieee_scores([], checks)
    assert result.coverage_pct == 25.0
    assert result.overall_score is None


def test_proportional_frontend_ux_scoring_avoids_triple_counting():
    """Single dead 3rd-party subresource observed across BRW-002/004 + CMP-* must not collapse score to 0.0."""
    checks = [
        {"category": "frontend_ux", "state": "failed"},
        {"category": "frontend_ux", "state": "passed"},
        {"category": "frontend_ux", "state": "passed"},
    ]
    findings = [
        {
            "rule_id": "BRW-004",
            "category": "frontend_ux",
            "severity": "medium",
            "confidence": "high",
            "verification": "confirmed",
            "affected_asset": "https://raghulraja.is-a.dev/",
        },
        {
            "rule_id": "BRW-002",
            "category": "frontend_ux",
            "severity": "medium",
            "confidence": "high",
            "verification": "confirmed",
            "affected_asset": "https://raghulraja.is-a.dev/",
        },
        {
            "rule_id": "CMP-CHROMIUM",
            "category": "frontend_ux",
            "severity": "medium",
            "confidence": "high",
            "verification": "confirmed",
            "affected_asset": "https://raghulraja.is-a.dev/",
        },
        {
            "rule_id": "CMP-FIREFOX",
            "category": "frontend_ux",
            "severity": "medium",
            "confidence": "high",
            "verification": "confirmed",
            "affected_asset": "https://raghulraja.is-a.dev/",
        },
        {
            "rule_id": "CMP-WEBKIT",
            "category": "frontend_ux",
            "severity": "medium",
            "confidence": "high",
            "verification": "confirmed",
            "affected_asset": "https://raghulraja.is-a.dev/",
        },
    ]
    result = compute_ieee_scores(findings, checks)
    ux = result.categories["frontend_ux"]
    assert ux.status == "scored"
    assert ux.score is not None and ux.score >= 55.0
    assert ux.burden < 6.0
