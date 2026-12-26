"""Shared Hydrated Playwright Snapshot & Media-Abort Filtering Helpers."""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from workers.base.engine_adapter import EngineConfig

_BENIGN_MEDIA_EXTS = (".mp4", ".webm", ".ogg", ".mp3", ".m4a", ".avif", ".webp", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".woff", ".woff2")
_MAX_HTML_BYTES = 1_500_000


def is_benign_aborted_request(url: str, reason: str) -> bool:
    """Return True for benign browser-aborted media/prefetch cancellations, never for real DNS/network errors."""
    return "ERR_ABORTED" in (reason or "")


async def navigate_and_settle(page: Any, url: str, timeout_ms: int = 25000, settle_ms: int = 1200) -> Any:
    """Wait for page 'load' (gracefully falling back on timeout if DOM loaded) plus brief hydration settle."""
    response = None
    try:
        response = await page.goto(url, wait_until="load", timeout=timeout_ms)
    except Exception as exc:
        if "Timeout" not in type(exc).__name__ and "Timeout" not in str(exc):
            raise
    await page.wait_for_timeout(settle_ms)
    return response


def get_hydrated_snapshot(config: EngineConfig) -> Optional[Dict[str, Any]]:
    ctx = config.integration_context or {}
    snap = ctx.get("hydrated_snapshot")
    return snap if isinstance(snap, dict) else None


def get_hydrated_html(config: EngineConfig) -> Optional[str]:
    snap = get_hydrated_snapshot(config)
    html = snap.get("rendered_html") if snap else None
    return html if isinstance(html, str) and html.strip() else None


async def capture_hydrated_snapshot(url: str, config: EngineConfig) -> Optional[Dict[str, Any]]:
    """Capture one bounded hydrated Chromium DOM + network snapshot and promptly close browser."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        return None

    proxy_url = os.environ.get("EGRESS_PROXY_URL", "").strip()
    launch_kwargs: Dict[str, Any] = {
        "headless": True,
        "args": ["--disable-dev-shm-usage", "--no-sandbox"],
    }
    if proxy_url and not config.allow_local_hosts:
        launch_kwargs["proxy"] = {"server": proxy_url}

    network_hosts: List[str] = []
    browser = None
    context = None
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_kwargs)
            context = await browser.new_context(viewport={"width": 1440, "height": 900})
            page = await context.new_page()

            def _on_req(req: Any) -> None:
                host = (urlparse(req.url).hostname or "").lower()
                if host and host not in network_hosts and len(network_hosts) < 100:
                    network_hosts.append(host)

            page.on("request", _on_req)
            resp = await navigate_and_settle(page, url, timeout_ms=25000, settle_ms=1200)
            dom_data = await page.evaluate("""async () => {
                const manifestEl = document.querySelector('link[rel~="manifest"]');
                let swCount = 0;
                try {
                    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
                        swCount = (await navigator.serviceWorker.getRegistrations()).length;
                    }
                } catch (e) {}
                const scripts = Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src') || '');
                const links = Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href') || '');
                const html = document.documentElement ? document.documentElement.outerHTML : '';
                return {
                    final_url: location.href,
                    manifest_href: manifestEl ? manifestEl.getAttribute('href') : null,
                    service_worker_registrations: swCount,
                    script_srcs: scripts.slice(0, 100),
                    links: links.slice(0, 200),
                    rendered_html: html,
                };
            }""")
            rendered_html = (dom_data.get("rendered_html") or "")[:_MAX_HTML_BYTES]
            return {
                "status_code": resp.status if resp else None,
                "final_url": dom_data.get("final_url") or url,
                "manifest_href": dom_data.get("manifest_href"),
                "service_worker_registrations": int(dom_data.get("service_worker_registrations") or 0),
                "script_srcs": dom_data.get("script_srcs") or [],
                "network_hosts": network_hosts,
                "links": dom_data.get("links") or [],
                "rendered_html": rendered_html,
            }
    except Exception:
        return None
    finally:
        if context is not None:
            try:
                await context.close()
            except Exception:
                pass
        if browser is not None:
            try:
                await browser.close()
            except Exception:
                pass
