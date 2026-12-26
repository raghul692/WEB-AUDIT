"""Accessibility (WCAG 2.2 AA Automated Observations) Engine Adapter."""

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
from workers.engines._snapshot import get_hydrated_html

MANUAL_REVIEW_GAPS = [
    "Keyboard-only completion of critical interactive journeys",
    "Screen-reader announcements and dynamic live-region order",
    "Focus trap and Escape handling in modals and menus",
    "Captions, transcripts, and prefers-reduced-motion behavior",
]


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


class AxeEngine(EngineAdapter):
    """Performs automated WCAG 2.2 AA rule-based checks on hydrated DOM with manual-review caveats."""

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
        data = {
            "automated_disclaimer": "Rule-based hydrated DOM observations only (full axe-core runtime not bundled); does not establish full WCAG 2.2 AA conformance.",
            "manual_review_gaps": MANUAL_REVIEW_GAPS,
            "images_missing_alt": imgs_missing_alt[:20],
            "unlabelled_inputs": unlabelled_inputs[:20],
            "missing_html_lang": not bool(html_lang),
            "empty_links": empty_links[:20],
            "missing_main_landmark": not has_main,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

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

        findings: List[Finding] = []
        d = raw.data
        if d.get("images_missing_alt"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-002", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Images missing alt text attribute (automated observation)",
                description=f"Found {len(d['images_missing_alt'])} <img> element(s) without an alt attribute.",
                recommendation="Add descriptive alt text for informative images or alt=\"\" for decorative images.",
                target_url=raw.target_url,
                evidence=redact_evidence({"images_missing_alt": d["images_missing_alt"], "manual_review_gaps": MANUAL_REVIEW_GAPS}),
                coverage_completed=True, category="accessibility", affected_asset=raw.target_url,
                location_pointer="dom:img:not([alt])", confidence_rationale="Directly observed missing alt attributes in HTML DOM.",
            ))
        if d.get("unlabelled_inputs"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-003", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Form controls without programmatic labels",
                description=f"Found {len(d['unlabelled_inputs'])} form input(s) missing <label> or aria-label.",
                recommendation="Associate a <label for=\"...\"> or aria-label with every form control.",
                target_url=raw.target_url,
                evidence=redact_evidence({"unlabelled_inputs": d["unlabelled_inputs"]}),
                coverage_completed=True, category="accessibility", affected_asset=raw.target_url,
                location_pointer="dom:input", confidence_rationale="Directly inspected form controls and label associations.",
            ))
        if d.get("missing_html_lang"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-004", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Document lacks <html lang> declaration",
                description="Screen readers require a valid lang attribute on <html> to select pronunciation rules.",
                recommendation="Add <html lang=\"en\"> (or the page's primary language code).",
                target_url=raw.target_url, evidence=redact_evidence({"missing_html_lang": True}),
                coverage_completed=True, category="accessibility", affected_asset=raw.target_url,
                location_pointer="dom:html[lang]", confidence_rationale="Inspected root <html> attributes.",
            ))
        if d.get("empty_links"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-005", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Links missing accessible text",
                description=f"Found {len(d['empty_links'])} anchor(s) without visible text or aria-label.",
                recommendation="Provide descriptive link text or an aria-label attribute.",
                target_url=raw.target_url, evidence=redact_evidence({"empty_links": d["empty_links"]}),
                coverage_completed=True, category="accessibility", affected_asset=raw.target_url,
                location_pointer="dom:a", confidence_rationale="Inspected anchor accessible names in HTML.",
            ))
        if d.get("missing_main_landmark"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="A11Y-006", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Missing <main> landmark region",
                description="Page lacks a <main> element or role=\"main\" landmark for keyboard/screen-reader skip navigation.",
                recommendation="Wrap primary page content in a <main> landmark.",
                target_url=raw.target_url, evidence=redact_evidence({"missing_main_landmark": True}),
                coverage_completed=True, category="accessibility", affected_asset=raw.target_url,
                location_pointer="dom:main", confidence_rationale="Inspected landmark roles in HTML.",
            ))
        return findings
