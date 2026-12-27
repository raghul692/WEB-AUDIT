"""Accessibility (Offline axe-core + WCAG Fallback) Engine Adapter."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from bs4 import BeautifulSoup, Comment
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)
from workers.engines._snapshot import get_hydrated_html, get_hydrated_snapshot

MANUAL_REVIEW_GAPS = [
    "Keyboard-only completion of critical interactive journeys",
    "Screen-reader announcements and dynamic live-region order",
    "Focus trap and Escape handling in modals and menus",
    "Captions, transcripts, and prefers-reduced-motion behavior",
]

_AXE_RULE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
_IMPACT_TO_SEVERITY: Dict[str, str] = {
    "critical": "critical",
    "serious": "high",
    "moderate": "medium",
    "minor": "low",
}


def _anchor_has_accessible_name(anchor) -> bool:
    if anchor.get("aria-label") or anchor.get("aria-labelledby") or anchor.get("title"):
        return True
    if anchor.find("img", alt=True):
        return True
    text_parts = [
        t.strip()
        for t in anchor.find_all(string=True)
        if not isinstance(t, Comment) and t.strip()
    ]
    return bool(text_parts)


def _is_aria_hidden(el) -> bool:
    if str(el.get("aria-hidden", "")).lower() == "true":
        return True
    return bool(el.find_parent(attrs={"aria-hidden": lambda v: str(v).lower() == "true"}))


def _first_selector_pointer(violation: Dict[str, Any]) -> str:
    rule_id = str(violation.get("id") or "unknown")
    nodes = violation.get("nodes") or []
    if nodes and isinstance(nodes[0], dict):
        targets = nodes[0].get("target") or []
        if targets:
            return f"axe:{rule_id}:{str(targets[0])[:160]}"[:255]
    return f"axe:{rule_id}"[:255]


class AxeEngine(EngineAdapter):
    """Executes offline axe-core (WCAG 2.0/2.1 A & AA) on hydrated DOM, with HTML fallback if snapshot fails."""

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
            estimated_duration_seconds=60,
            work_items=[target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ok, err = safe_url_check(plan.target_url, self.config)
        if not ok:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": err}, [err or "URL validation failed"], started_at,
                [CheckResult("A11Y-000", "accessibility", "not_tested", err)],
            )

        snap = get_hydrated_snapshot(self.config)
        axe_results = snap.get("axe_results") if isinstance(snap, dict) else None
        if isinstance(axe_results, dict):
            return self._build_axe_runtime_result(plan.target_url, started_at, axe_results)

        html_source = get_hydrated_html(self.config)
        if not html_source:
            try:
                resp = await safe_fetch(plan.target_url, self.config)
                html_source = resp.text
            except Exception as exc:
                return build_raw_result(
                    self.engine_name, plan.target_url, "failed",
                    {"error": str(exc)}, [str(exc)], started_at,
                    [CheckResult("A11Y-000", "accessibility", "not_tested", str(exc))],
                )

        return self._execute_html_fallback(plan.target_url, started_at, html_source, snap)

    def _build_axe_runtime_result(
        self,
        target_url: str,
        started_at: datetime,
        axe_results: Dict[str, Any],
    ) -> RawResult:
        violations = list(axe_results.get("violations") or [])
        passes_count = int(axe_results.get("passes_count") or 0)
        incomplete_count = int(axe_results.get("incomplete_count") or 0)
        axe_version = str(axe_results.get("axe_version") or "unknown")

        checks = [
            CheckResult(
                "A11Y-001",
                "accessibility",
                "failed" if violations else "passed",
                f"axe-core v{axe_version}: {passes_count} passed, {len(violations)} violated",
            )
        ]
        for v in violations[:50]:
            vid = str(v.get("id") or "unknown").upper()
            checks.append(
                CheckResult(
                    f"AXE-{vid[:48]}",
                    "accessibility",
                    "failed",
                    str(v.get("help") or "")[:200],
                )
            )

        data = {
            "execution_mode": "axe_core_playwright",
            "axe_core_version": axe_version,
            "rule_tags": _AXE_RULE_TAGS,
            "passes_count": passes_count,
            "incomplete_count": incomplete_count,
            "violations_count": len(violations),
            "violations": violations,
            "automated_disclaimer": (
                f"Executed offline axe-core v{axe_version} (WCAG 2.0/2.1 A & AA tags) on hydrated Chromium DOM. "
                "Automated checks do not replace manual keyboard and screen-reader verification."
            ),
            "manual_review_gaps": MANUAL_REVIEW_GAPS,
        }
        return build_raw_result(self.engine_name, target_url, "completed", data, [], started_at, checks)

    def _execute_html_fallback(
        self,
        target_url: str,
        started_at: datetime,
        html_source: str,
        snap: Dict[str, Any] | None,
    ) -> RawResult:
        soup = BeautifulSoup(html_source, "html.parser")
        imgs_missing_alt = [
            str(img)[:160]
            for img in soup.find_all("img")
            if img.get("alt") is None and not _is_aria_hidden(img)
        ]
        html_lang = (soup.html.get("lang") or "").strip() if soup.html else ""
        unlabelled_inputs = self._find_unlabelled_inputs(soup)
        empty_links = [
            str(a)[:160]
            for a in soup.find_all("a", href=True)
            if not _is_aria_hidden(a) and not _anchor_has_accessible_name(a)
        ]
        has_main = bool(soup.find("main") or soup.find(attrs={"role": "main"}))

        checks = [
            CheckResult("A11Y-002", "accessibility", "failed" if imgs_missing_alt else "passed"),
            CheckResult("A11Y-003", "accessibility", "failed" if unlabelled_inputs else "passed"),
            CheckResult("A11Y-004", "accessibility", "passed" if html_lang else "failed"),
            CheckResult("A11Y-005", "accessibility", "failed" if empty_links else "passed"),
            CheckResult("A11Y-006", "accessibility", "passed" if has_main else "failed"),
        ]
        fallback_reason = (snap or {}).get("axe_error") or "Playwright axe-core snapshot unavailable"
        data = {
            "execution_mode": "html_fallback",
            "automated_disclaimer": (
                f"Degraded HTML fallback ({fallback_reason}); does not establish full WCAG 2.2 AA conformance."
            ),
            "manual_review_gaps": MANUAL_REVIEW_GAPS,
            "images_missing_alt": imgs_missing_alt[:20],
            "unlabelled_inputs": unlabelled_inputs[:20],
            "missing_html_lang": not bool(html_lang),
            "empty_links": empty_links[:20],
            "missing_main_landmark": not has_main,
        }
        return build_raw_result(self.engine_name, target_url, "completed", data, [], started_at, checks)

    @staticmethod
    def _find_unlabelled_inputs(soup: BeautifulSoup) -> List[str]:
        label_fors = {lbl.get("for") for lbl in soup.find_all("label") if lbl.get("for")}
        missing: List[str] = []
        for inp in soup.find_all(["input", "select", "textarea"]):
            if inp.get("type") in ("hidden", "submit", "button", "reset") or _is_aria_hidden(inp):
                continue
            inp_id = inp.get("id")
            has_label = bool(
                (inp_id and inp_id in label_fors)
                or inp.get("aria-label")
                or inp.get("aria-labelledby")
                or inp.get("title")
                or inp.find_parent("label")
            )
            if not has_label:
                missing.append(str(inp)[:160])
        return missing

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Accessibility scan did not complete"
            return [not_tested_finding(self.engine_name, "A11Y-000", "accessibility", raw.target_url, reason, raw.data)]

        d = raw.data or {}
        if d.get("execution_mode") == "axe_core_playwright":
            return self._normalize_axe_violations(raw.target_url, d)
        return self._normalize_html_fallback(raw.target_url, d)

    def _normalize_axe_violations(self, target_url: str, d: Dict[str, Any]) -> List[Finding]:
        findings: List[Finding] = []
        axe_version = d.get("axe_core_version", "unknown")
        for v in d.get("violations", []):
            vid = str(v.get("id") or "unknown")
            impact = str(v.get("impact") or "moderate").lower()
            severity = _IMPACT_TO_SEVERITY.get(impact, "medium")
            help_text = str(v.get("help") or vid)
            help_url = str(v.get("helpUrl") or "")
            nodes_count = int(v.get("nodes_count") or len(v.get("nodes") or []))
            findings.append(
                Finding(
                    engine=self.engine_name,
                    rule_id=f"AXE-{vid.upper()}"[:64],
                    rule_version="1.0.0",
                    severity=severity,
                    confidence="high",
                    verification="confirmed",
                    title=f"{help_text} (axe-core)"[:255],
                    description=f"{v.get('description') or help_text} ({nodes_count} affected DOM node(s)).",
                    recommendation=(
                        f"Resolve WCAG rule '{vid}': {help_text}."
                        + (f" Reference: {help_url}" if help_url else "")
                    ),
                    target_url=target_url,
                    evidence=redact_evidence(
                        {
                            "execution_mode": "axe_core_playwright",
                            "axe_core_version": axe_version,
                            "axe_rule_id": vid,
                            "impact": impact,
                            "tags": v.get("tags", []),
                            "help_url": help_url,
                            "nodes_count": nodes_count,
                            "sample_nodes": v.get("nodes", []),
                            "passes_count": d.get("passes_count", 0),
                            "manual_review_gaps": MANUAL_REVIEW_GAPS,
                        }
                    ),
                    coverage_completed=True,
                    category="accessibility",
                    affected_asset=target_url,
                    location_pointer=_first_selector_pointer(v),
                    confidence_rationale=f"Directly executed offline axe-core v{axe_version} in hydrated Chromium DOM.",
                )
            )
        return findings

    def _normalize_html_fallback(self, target_url: str, d: Dict[str, Any]) -> List[Finding]:
        findings: List[Finding] = []
        if d.get("images_missing_alt"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-002", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Images missing alt text attribute (automated observation)",
                description=f"Found {len(d['images_missing_alt'])} <img> element(s) without an alt attribute.",
                recommendation="Add descriptive alt text for informative images or alt=\"\" for decorative images.",
                target_url=target_url,
                evidence=redact_evidence({"images_missing_alt": d["images_missing_alt"], "manual_review_gaps": MANUAL_REVIEW_GAPS}),
                coverage_completed=True, category="accessibility", affected_asset=target_url,
                location_pointer="dom:img:not([alt])", confidence_rationale="Directly observed missing alt attributes in HTML DOM.",
            ))
        if d.get("unlabelled_inputs"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-003", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Form controls without programmatic labels",
                description=f"Found {len(d['unlabelled_inputs'])} form input(s) missing <label> or aria-label.",
                recommendation="Associate a <label for=\"...\"> or aria-label with every form control.",
                target_url=target_url,
                evidence=redact_evidence({"unlabelled_inputs": d["unlabelled_inputs"]}),
                coverage_completed=True, category="accessibility", affected_asset=target_url,
                location_pointer="dom:input", confidence_rationale="Directly inspected form controls and label associations.",
            ))
        if d.get("missing_html_lang"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-004", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Document lacks <html lang> declaration",
                description="Screen readers require a valid lang attribute on <html> to select pronunciation rules.",
                recommendation="Add <html lang=\"en\"> (or the page's primary language code).",
                target_url=target_url, evidence=redact_evidence({"missing_html_lang": True}),
                coverage_completed=True, category="accessibility", affected_asset=target_url,
                location_pointer="dom:html[lang]", confidence_rationale="Inspected root <html> attributes.",
            ))
        if d.get("empty_links"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-005", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Links missing accessible text",
                description=f"Found {len(d['empty_links'])} anchor(s) without visible text or aria-label.",
                recommendation="Provide descriptive link text or an aria-label attribute.",
                target_url=target_url, evidence=redact_evidence({"empty_links": d["empty_links"]}),
                coverage_completed=True, category="accessibility", affected_asset=target_url,
                location_pointer="dom:a", confidence_rationale="Inspected anchor accessible names in HTML.",
            ))
        if d.get("missing_main_landmark"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-006", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Missing <main> landmark region",
                description="Page lacks a <main> element or role=\"main\" landmark for keyboard/screen-reader skip navigation.",
                recommendation="Wrap primary page content in a <main> landmark.",
                target_url=target_url, evidence=redact_evidence({"missing_main_landmark": True}),
                coverage_completed=True, category="accessibility", affected_asset=target_url,
                location_pointer="dom:main", confidence_rationale="Inspected landmark roles in HTML.",
            ))
        return findings
