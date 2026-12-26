"""SEO & Indexability Engine Adapter."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_origin,
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)
from workers.engines._snapshot import get_hydrated_html


class SeoEngine(EngineAdapter):
    """Analyzes title tags, meta descriptions, headings, canonicals, robots, and sitemaps."""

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
            estimated_duration_seconds=30,
            work_items=[target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ok, err = safe_url_check(plan.target_url, self.config)
        if not ok:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": err}, [err or "URL validation failed"], started_at,
                [CheckResult("SEO-000", "seo", "not_tested", err)],
            )

        try:
            resp = await safe_fetch(plan.target_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("SEO-000", "seo", "not_tested", str(exc))],
            )

        html_source = get_hydrated_html(self.config) or resp.text
        soup = BeautifulSoup(html_source, "html.parser")
        title_text = soup.title.string.strip() if soup.title and soup.title.string else ""
        meta_desc_tag = soup.find("meta", attrs={"name": lambda v: v and v.lower() == "description"})
        meta_desc = (meta_desc_tag.get("content") or "").strip() if meta_desc_tag else ""
        h1_tags = [h.get_text(strip=True) for h in soup.find_all("h1")]
        canonical_tag = soup.find("link", attrs={"rel": lambda v: v and "canonical" in [x.lower() for x in (v if isinstance(v, list) else [v])]})
        canonical_href = (canonical_tag.get("href") or "").strip() if canonical_tag else ""
        html_lang = (soup.html.get("lang") or "").strip() if soup.html else ""
        robots_meta_tag = soup.find("meta", attrs={"name": lambda v: v and v.lower() == "robots"})
        robots_meta = (robots_meta_tag.get("content") or "").lower() if robots_meta_tag else ""
        x_robots = resp.headers.get("x-robots-tag", "").lower()

        origin = build_origin(plan.target_url)
        robots_txt_status = await self._check_url_status(urljoin(origin, "/robots.txt"))
        sitemap_status = await self._check_url_status(urljoin(origin, "/sitemap.xml"))

        json_ld_errors: List[str] = []
        for script in soup.find_all("script", attrs={"type": "application/ld+json"}):
            try:
                json.loads(script.string or "{}")
            except json.JSONDecodeError as exc:
                json_ld_errors.append(str(exc))

        checks = [
            CheckResult("SEO-001", "seo", "passed" if title_text else "failed"),
            CheckResult("SEO-002", "seo", "passed" if meta_desc else "failed"),
            CheckResult("SEO-003", "seo", "passed" if len(h1_tags) == 1 else "failed"),
            CheckResult("SEO-004", "seo", "passed" if canonical_href else "failed"),
            CheckResult("SEO-005", "seo", "passed" if html_lang else "failed"),
            CheckResult("SEO-006", "seo", "failed" if ("noindex" in robots_meta or "noindex" in x_robots) else "passed"),
            CheckResult("SEO-007", "seo", "passed" if robots_txt_status == 200 else "failed"),
            CheckResult("SEO-008", "seo", "passed" if sitemap_status == 200 else "failed"),
        ]

        data = {
            "title": title_text,
            "title_length": len(title_text),
            "meta_description": meta_desc,
            "h1_count": len(h1_tags),
            "headings": {
                "h1": len(h1_tags),
                "h2": len(soup.find_all("h2")),
                "h3": len(soup.find_all("h3")),
            },
            "canonical": canonical_href,
            "html_lang": html_lang,
            "robots_meta": robots_meta,
            "x_robots_tag": x_robots,
            "robots_txt_status": robots_txt_status,
            "sitemap_xml_status": sitemap_status,
            "json_ld_errors": json_ld_errors,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def _check_url_status(self, url: str) -> int | None:
        try:
            resp = await safe_fetch(url, self.config)
            return resp.status_code
        except Exception:
            return None

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "SEO scan did not complete"
            return [not_tested_finding(self.engine_name, "SEO-000", "seo", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        d = raw.data
        if not d.get("title"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEO-001", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Missing HTML <title> tag",
                description="Page does not have a non-empty <title> element.",
                recommendation="Add a concise, unique <title> (30-60 characters).",
                target_url=raw.target_url, evidence=redact_evidence({"title": d.get("title", "")}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="head:title", confidence_rationale="Parsed HTML <title> tag directly.",
            ))
        if not d.get("meta_description"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEO-002", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Missing meta description",
                description="Page lacks a <meta name=\"description\"> tag.",
                recommendation="Provide a clear 120-160 character meta description.",
                target_url=raw.target_url, evidence=redact_evidence({"meta_description": ""}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="head:meta[name=description]", confidence_rationale="Parsed HTML meta tags directly.",
            ))
        if d.get("h1_count", 0) != 1:
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEO-003", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title=f"Unexpected H1 heading count ({d.get('h1_count', 0)})",
                description="Pages should expose a single clear <h1> heading for semantic hierarchy.",
                recommendation="Use exactly one descriptive <h1> element per page.",
                target_url=raw.target_url, evidence=redact_evidence({"headings": d.get("headings")}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="body:h1", confidence_rationale="Counted <h1> elements in HTML.",
            ))
        if not d.get("canonical"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEO-004", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Missing canonical link element",
                description="Page does not specify <link rel=\"canonical\">.",
                recommendation="Add a self-referencing canonical URL to avoid duplicate-content ambiguity.",
                target_url=raw.target_url, evidence=redact_evidence({"canonical": ""}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="head:link[rel=canonical]", confidence_rationale="Inspected <head> link tags.",
            ))
        if not d.get("html_lang"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEO-005", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Missing <html lang> attribute",
                description="Root <html> element does not declare a primary language.",
                recommendation="Add a valid BCP-47 lang attribute such as <html lang=\"en\">.",
                target_url=raw.target_url, evidence=redact_evidence({"html_lang": ""}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="html[lang]", confidence_rationale="Inspected root <html> element.",
            ))
        if d.get("sitemap_xml_status") != 200:
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEO-008", rule_version="1.0.0",
                severity="informational", confidence="high", verification="confirmed",
                title="sitemap.xml not reachable at origin",
                description=f"GET /sitemap.xml returned status {d.get('sitemap_xml_status')}.",
                recommendation="Publish an XML sitemap and reference it in robots.txt (crawl directive only).",
                target_url=raw.target_url, evidence=redact_evidence({"sitemap_xml_status": d.get("sitemap_xml_status")}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="/sitemap.xml", confidence_rationale="Direct HTTP probe of /sitemap.xml.",
            ))
        return findings
