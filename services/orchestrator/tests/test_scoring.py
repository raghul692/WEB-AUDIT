"""Unit tests for IEEE Master Spec Scoring Engine."""

from app.scoring import FORMULA_VERSION, compute_coverage, compute_ieee_scores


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
    assert result.categories["frontend_ux"].status == "insufficient_evidence"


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
