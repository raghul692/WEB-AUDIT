"""Bounded Same-Origin Crawler Engine Adapter."""

from __future__ import annotations

import re
from collections import deque
from datetime import datetime, timezone
from typing import Any, Dict, List, Set, Tuple
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_origin,
    build_raw_result,
    matches_scope,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)
from workers.engines._snapshot import capture_hydrated_snapshot


def _normalize_crawl_url(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path or "/"
    query = f"?{parsed.query}" if parsed.query else ""
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}{path}{query}"


def _same_origin(u1: str, u2: str) -> bool:
    p1, p2 = urlparse(u1), urlparse(u2)
    return p1.scheme.lower() == p2.scheme.lower() and p1.netloc.lower() == p2.netloc.lower()


class CrawlerEngine(EngineAdapter):
    """Discovers same-origin pages and public assets within strict crawl budgets."""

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
            estimated_pages=min(self.config.max_pages, 100),
            estimated_duration_seconds=120,
            work_items=[target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ok, err = safe_url_check(plan.target_url, self.config)
        if not ok:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": err}, [err or "URL validation failed"], started_at,
                [CheckResult("CRW-000", "seo", "not_tested", err)],
            )

        max_pages = min(self.config.max_pages, 100)
        max_depth = min(self.config.max_depth, 4)
        max_requests = min(self.config.max_requests, 500)

        origin = build_origin(plan.target_url)
        robots_hints, robots_status = await self._fetch_robots(origin)
        sitemap_urls = await self._fetch_sitemap(origin)

        queue: deque[Tuple[str, int, str]] = deque()
        queue.append((_normalize_crawl_url(plan.target_url), 0, "seed"))
        for sm_url in sitemap_urls[:25]:
            if _same_origin(sm_url, origin):
                queue.append((_normalize_crawl_url(sm_url), 1, "sitemap"))

        hydrated_snapshot = await capture_hydrated_snapshot(plan.target_url, self.config)
        if hydrated_snapshot:
            base_spa = hydrated_snapshot.get("final_url") or plan.target_url
            for raw_href in hydrated_snapshot.get("links", []):
                href = str(raw_href).strip()
                if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
                    continue
                cand = _normalize_crawl_url(urljoin(base_spa, href))
                if _same_origin(cand, origin):
                    queue.append((cand, 1, "spa_link"))

        visited: Set[str] = set()
        assets: List[Dict[str, Any]] = []
        out_of_scope: List[str] = []
        requests_made = 0

        while queue and len(assets) < max_pages and requests_made < max_requests:
            if self.is_cancelled():
                break
            url, depth, source = queue.popleft()
            if url in visited or depth > max_depth:
                continue
            visited.add(url)

            if not _same_origin(url, origin) or not matches_scope(url, plan.scope_patterns):
                out_of_scope.append(url)
                continue

            requests_made += 1
            asset, child_links = await self._crawl_one(url, depth, source)
            assets.append(asset)
            for link in child_links:
                if link not in visited:
                    queue.append((link, depth + 1, "html_link"))

        truncated = bool(queue) and (len(assets) >= max_pages or requests_made >= max_requests)
        has_fetched_asset = any(a.get("status_code") is not None for a in assets)
        checks = [
            CheckResult("CRW-001", "seo", "passed" if has_fetched_asset else "not_tested"),
            CheckResult("CRW-002", "seo", "passed" if robots_status == 200 else "not_applicable"),
        ]
        data = {
            "assets": assets,
            "discovered_urls": [a["canonical_url"] for a in assets if a.get("status_code") and a["status_code"] < 400],
            "out_of_scope": out_of_scope[:50],
            "robots_txt_status": robots_status,
            "robots_disallow_hints": robots_hints[:20],
            "sitemap_urls_count": len(sitemap_urls),
            "requests_made": requests_made,
            "truncated": truncated,
            "hydrated_snapshot": hydrated_snapshot,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def _fetch_robots(self, origin: str) -> Tuple[List[str], int | None]:
        try:
            resp = await safe_fetch(urljoin(origin, "/robots.txt"), self.config)
            hints = [
                line.split(":", 1)[1].strip()
                for line in resp.text.splitlines()
                if line.lower().startswith("disallow:")
            ]
            return hints, resp.status_code
        except Exception:
            return [], None

    async def _fetch_sitemap(self, origin: str) -> List[str]:
        try:
            resp = await safe_fetch(urljoin(origin, "/sitemap.xml"), self.config)
            if resp.status_code != 200:
                return []
            body = resp.text[:2_000_000]
            if re.search(r"<!\s*(DOCTYPE|ENTITY)", body, re.IGNORECASE):
                return []
            return [
                match.strip()
                for match in re.findall(r"<loc[^>]*>\s*([^<\s]+)\s*</loc>", body, re.IGNORECASE)
                if match.strip()
            ]
        except Exception:
            return []

    async def _crawl_one(self, url: str, depth: int, source: str) -> Tuple[Dict[str, Any], List[str]]:
        try:
            resp = await safe_fetch(url, self.config)
            ctype = resp.headers.get("content-type", "")
            links: List[str] = []
            if "html" in ctype.lower():
                soup = BeautifulSoup(resp.text, "html.parser")
                for anchor in soup.find_all("a", href=True):
                    href = anchor["href"].strip()
                    if href.startswith(("#", "mailto:", "tel:", "javascript:")):
                        continue
                    links.append(_normalize_crawl_url(urljoin(url, href)))
            return {
                "discovered_url": url,
                "canonical_url": _normalize_crawl_url(str(resp.url)),
                "status_code": resp.status_code,
                "content_type": ctype[:120],
                "depth": depth,
                "source": source,
                "fetch_status": "fetched",
                "scope_disposition": "include",
            }, links
        except Exception as exc:
            return {
                "discovered_url": url,
                "canonical_url": url,
                "status_code": None,
                "content_type": None,
                "depth": depth,
                "source": source,
                "fetch_status": f"error:{type(exc).__name__}",
                "scope_disposition": "include",
            }, []

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Crawler failed"
            return [not_tested_finding(self.engine_name, "CRW-000", "seo", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        if raw.data.get("truncated"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="CRW-003", rule_version="1.0.0",
                severity="informational", confidence="high", verification="confirmed",
                title="Crawl expansion stopped at configured page/request budget",
                description="Discovery reached max_pages or max_requests ceiling; unvisited routes were not tested.",
                recommendation="Review scope include/exclude rules if critical routes were outside the budget.",
                target_url=raw.target_url,
                evidence=redact_evidence({"requests_made": raw.data.get("requests_made"), "assets_count": len(raw.data.get("assets", []))}),
                coverage_completed=True, category="seo", affected_asset=raw.target_url,
                location_pointer="crawler:budget", confidence_rationale="Bounded crawl reached configured cap.",
            ))
        return findings
