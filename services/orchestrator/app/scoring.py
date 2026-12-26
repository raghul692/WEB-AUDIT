"""Exact IEEE Master Spec Scoring & Coverage Engine (v1.0.0).

Implements Eq. (1) category risk-burden score and Eq. (2) independent coverage metric.
- `not_applicable` ONLY excluded from denominator.
- Zero denominator yields `coverage_pct: None, coverage_status: "not_applicable"`.
- Closed dispositions (`resolved`, `false_positive`, `accepted_risk`) excluded from active burden.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional

FORMULA_VERSION = "1.0.0"

SEVERITY_WEIGHTS: Dict[str, float] = {
    "critical": 10.0,
    "high": 6.0,
    "medium": 3.0,
    "low": 1.0,
    "informational": 0.25,
}

CONFIDENCE_FACTORS: Dict[str, float] = {
    "high": 1.0,
    "medium": 0.7,
    "low": 0.4,
}

VERIFICATION_FACTORS: Dict[str, float] = {
    "confirmed": 1.0,
    "likely": 0.7,
    "potential": 0.4,
    "not_reproducible": 0.0,
    "not_tested": 0.0,
    "not_applicable": 0.0,
}

CATEGORY_WEIGHTS: Dict[str, float] = {
    "security": 0.30,
    "reliability": 0.15,
    "performance": 0.15,
    "accessibility": 0.10,
    "seo": 0.10,
    "frontend_ux": 0.10,
    "api": 0.05,
    "privacy": 0.05,
}

CATEGORY_NORMALIZATION_B: Dict[str, float] = {
    "security": 25.0,
    "reliability": 15.0,
    "performance": 15.0,
    "accessibility": 12.0,
    "seo": 12.0,
    "frontend_ux": 12.0,
    "api": 10.0,
    "privacy": 10.0,
}

COMPLETED_CHECK_STATES = {"passed", "failed"}
APPLICABLE_EXCLUDED_STATES = {"not_applicable"}
CLOSED_FINDING_STATUSES = {"resolved", "false_positive", "accepted_risk"}


@dataclass
class CategoryScoreResult:
    category: str
    score: Optional[float]
    status: str  # "scored" | "insufficient_evidence" | "not_applicable"
    weight: float
    burden: float
    completed_applicable: int
    planned_applicable: int
    coverage_pct: Optional[float]


@dataclass
class ScanScoreResult:
    formula_version: str
    overall_score: Optional[float]
    coverage_pct: Optional[float]
    coverage_status: str  # "measured" | "not_applicable"
    completed_applicable: int
    planned_applicable: int
    categories: Dict[str, CategoryScoreResult] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "formula_version": self.formula_version,
            "overall_score": self.overall_score,
            "coverage_pct": self.coverage_pct,
            "coverage_status": self.coverage_status,
            "completed_applicable": self.completed_applicable,
            "planned_applicable": self.planned_applicable,
            "categories": {
                k: {
                    "score": v.score,
                    "status": v.status,
                    "weight": v.weight,
                    "burden": v.burden,
                    "completed_applicable": v.completed_applicable,
                    "planned_applicable": v.planned_applicable,
                    "coverage_pct": v.coverage_pct,
                }
                for k, v in self.categories.items()
            },
        }


def _get_field(item: Any, key: str, default: Any = None) -> Any:
    if isinstance(item, dict):
        return item.get(key, default)
    return getattr(item, key, default)


def compute_coverage(checks: Iterable[Any]) -> tuple[Optional[float], str, int, int]:
    """Compute Eq. (2): C = 100 * N_completed_applicable / N_planned_applicable."""
    planned_applicable = 0
    completed_applicable = 0
    for chk in checks:
        state = str(_get_field(chk, "state", "not_tested")).lower()
        if state in APPLICABLE_EXCLUDED_STATES:
            continue
        planned_applicable += 1
        if state in COMPLETED_CHECK_STATES:
            completed_applicable += 1

    if planned_applicable == 0:
        return None, "not_applicable", 0, 0

    pct = round(100.0 * (completed_applicable / planned_applicable), 2)
    return pct, "measured", completed_applicable, planned_applicable


def _finding_raw_burden(f: Any) -> float:
    wf_status = str(_get_field(f, "status", "new")).lower()
    if wf_status in CLOSED_FINDING_STATUSES:
        return 0.0
    sev = str(_get_field(f, "severity", "informational")).lower()
    conf = str(_get_field(f, "confidence", "medium")).lower()
    ver = str(_get_field(f, "verification", "not_tested")).lower()
    return SEVERITY_WEIGHTS.get(sev, 0.25) * CONFIDENCE_FACTORS.get(conf, 0.7) * VERIFICATION_FACTORS.get(ver, 0.0)


def _deduplicated_asset_burden(asset_findings: List[Any]) -> float:
    """Apply proportional weighting so one subresource failure is not triple-counted across BRW/CMP."""
    active = [(f, _finding_raw_burden(f)) for f in asset_findings]
    active = [(f, b) for f, b in active if b > 0.0]
    if not active:
        return 0.0

    has_brw_network = any(str(_get_field(f, "rule_id", "")).upper() == "BRW-004" for f, _ in active)
    has_brw_core = any(
        str(_get_field(f, "rule_id", "")).upper() in {"BRW-002", "BRW-003", "BRW-004", "BRW-006"}
        for f, _ in active
    )
    cmp_burdens: List[float] = []
    total = 0.0
    for f, burden in active:
        rule_id = str(_get_field(f, "rule_id", "")).upper()
        if rule_id.startswith("CMP-"):
            cmp_burdens.append(burden)
            continue
        if rule_id == "BRW-002" and has_brw_network:
            total += burden * 0.25
            continue
        total += burden

    if cmp_burdens:
        max_cmp = max(cmp_burdens)
        total += (max_cmp * 0.25) if has_brw_core else max_cmp
    return total


def compute_category_burden(findings: Iterable[Any]) -> float:
    """Compute sum(w_i * c_i * v_i) for active findings with frontend_ux cross-engine dedup."""
    by_asset: Dict[str, List[Any]] = {}
    for f in findings:
        if str(_get_field(f, "status", "new")).lower() in CLOSED_FINDING_STATUSES:
            continue
        asset_key = str(_get_field(f, "affected_asset", "") or _get_field(f, "target_url", "") or "")
        by_asset.setdefault(asset_key, []).append(f)

    total = sum(_deduplicated_asset_burden(group) for group in by_asset.values())
    return round(total, 4)


def _has_critical_tls_block(findings: List[Any], scored_categories: int) -> bool:
    """Return True when a critical TLS failure blocked page loading across non-TLS categories."""
    if scored_categories > 1:
        return False
    return any(
        str(_get_field(f, "rule_id", "")).upper() == "TLS-003"
        and str(_get_field(f, "verification", "")).lower() == "confirmed"
        for f in findings
    )


def compute_ieee_scores(
    findings: List[Any],
    checks: List[Any],
    min_checks_for_evidence: int = 1,
) -> ScanScoreResult:
    """Compute exact IEEE Spec Eq. (1) and Eq. (2) scores with honest evidence gating."""
    overall_cov, cov_status, total_comp, total_plan = compute_coverage(checks)
    categories_out: Dict[str, CategoryScoreResult] = {}
    weighted_sum = 0.0
    active_weight_sum = 0.0
    scored_categories = 0

    for category, weight in CATEGORY_WEIGHTS.items():
        cat_checks = [c for c in checks if str(_get_field(c, "category", "")).lower() == category]
        cat_findings = [f for f in findings if str(_get_field(f, "category", "")).lower() == category]
        cat_cov, cat_cov_status, comp, plan = compute_coverage(cat_checks)
        burden = compute_category_burden(cat_findings)

        if cat_cov_status == "not_applicable" and not cat_findings:
            categories_out[category] = CategoryScoreResult(
                category=category, score=None, status="not_applicable",
                weight=weight, burden=burden, completed_applicable=0,
                planned_applicable=0, coverage_pct=None,
            )
            continue

        if comp < min_checks_for_evidence:
            categories_out[category] = CategoryScoreResult(
                category=category, score=None, status="insufficient_evidence",
                weight=weight, burden=burden, completed_applicable=comp,
                planned_applicable=plan, coverage_pct=cat_cov,
            )
            continue

        b_k = CATEGORY_NORMALIZATION_B.get(category, 15.0)
        s_k = round(100.0 * (1.0 - min(1.0, burden / b_k)), 2)
        categories_out[category] = CategoryScoreResult(
            category=category, score=s_k, status="scored",
            weight=weight, burden=burden, completed_applicable=comp,
            planned_applicable=plan, coverage_pct=cat_cov,
        )
        weighted_sum += s_k * weight
        active_weight_sum += weight
        scored_categories += 1

    majority_untested = overall_cov is not None and overall_cov < 50.0
    tls_blocked = _has_critical_tls_block(findings, scored_categories)
    if active_weight_sum <= 0 or majority_untested or tls_blocked:
        overall_score = None
    else:
        overall_score = round(weighted_sum / active_weight_sum, 2)

    return ScanScoreResult(
        formula_version=FORMULA_VERSION,
        overall_score=overall_score,
        coverage_pct=overall_cov,
        coverage_status=cov_status,
        completed_applicable=total_comp,
        planned_applicable=total_plan,
        categories=categories_out,
    )
