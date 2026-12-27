"""Shared Hydrated Playwright Snapshot, Offline axe-core & Chromium Lab CWV Helpers."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from workers.base.engine_adapter import EngineConfig

_MAX_HTML_BYTES = 1_500_000
_AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
_AXE_SCRIPT_CACHE: Optional[str] = None

_CWV_INIT_SCRIPT = """
(() => {
  const perf = {
    fcp_ms: null,
    lcp_ms: null,
    lcp_element: null,
    cls: 0,
    tbt_ms: 0,
    long_task_count: 0,
    _sessionValue: 0,
    _sessionEntries: [],
  };
  window.__waPerf = perf;

  const observe = (type, cb) => {
    try {
      const po = new PerformanceObserver((list) => cb(list.getEntries()));
      po.observe({ type, buffered: true });
    } catch (e) {}
  };

  observe("paint", (entries) => {
    for (const entry of entries) {
      if (entry.name === "first-contentful-paint") {
        perf.fcp_ms = Math.round(entry.startTime * 100) / 100;
      }
    }
  });

  observe("largest-contentful-paint", (entries) => {
    const last = entries[entries.length - 1];
    if (!last) return;
    perf.lcp_ms = Math.round(last.startTime * 100) / 100;
    if (last.element) {
      const idPart = last.element.id ? "#" + last.element.id : "";
      perf.lcp_element = (last.element.tagName.toLowerCase() + idPart).slice(0, 80);
    }
  });

  observe("layout-shift", (entries) => {
    for (const entry of entries) {
      if (entry.hadRecentInput) continue;
      const first = perf._sessionEntries[0];
      const prev = perf._sessionEntries[perf._sessionEntries.length - 1];
      const withinWindow = prev && (entry.startTime - prev.startTime < 1000) && (entry.startTime - first.startTime < 5000);
      if (withinWindow) {
        perf._sessionValue += entry.value;
        perf._sessionEntries.push(entry);
      } else {
        perf._sessionValue = entry.value;
        perf._sessionEntries = [entry];
      }
      if (perf._sessionValue > perf.cls) {
        perf.cls = Math.round(perf._sessionValue * 10000) / 10000;
      }
    }
  });

  observe("longtask", (entries) => {
    for (const entry of entries) {
      perf.long_task_count += 1;
      if (entry.duration > 50) {
        perf.tbt_ms = Math.round((perf.tbt_ms + (entry.duration - 50)) * 100) / 100;
      }
    }
  });
})();
"""

_DOM_AND_PERF_SCRIPT = """
async () => {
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

  const nav = performance.getEntriesByType('navigation')[0];
  let ttfbMs = null;
  let dclMs = null;
  let loadMs = null;
  let transferBytes = null;
  if (nav) {
    const rawTtfb = nav.responseStart > 0 ? Math.max(0, nav.responseStart - (nav.requestStart || 0)) : null;
    ttfbMs = rawTtfb !== null ? Math.round(rawTtfb * 100) / 100 : null;
    dclMs = nav.domContentLoadedEventEnd > 0 ? Math.round(nav.domContentLoadedEventEnd * 100) / 100 : null;
    loadMs = nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd * 100) / 100 : null;
    transferBytes = typeof nav.transferSize === 'number' ? nav.transferSize : null;
  }

  const paintFcp = performance.getEntriesByName('first-contentful-paint')[0];
  const p = window.__waPerf || {};
  const fcpMs = p.fcp_ms !== null && p.fcp_ms !== undefined
    ? p.fcp_ms
    : (paintFcp ? Math.round(paintFcp.startTime * 100) / 100 : null);

  return {
    final_url: location.href,
    manifest_href: manifestEl ? manifestEl.getAttribute('href') : null,
    service_worker_registrations: swCount,
    script_srcs: scripts.slice(0, 100),
    links: links.slice(0, 200),
    rendered_html: html,
    performance_metrics: {
      measurement_mode: "chromium_performance_observer",
      ttfb_ms: ttfbMs,
      fcp_ms: fcpMs,
      lcp_ms: p.lcp_ms ?? null,
      lcp_element: p.lcp_element ?? null,
      cls: typeof p.cls === 'number' ? p.cls : 0,
      tbt_ms: typeof p.tbt_ms === 'number' ? p.tbt_ms : 0,
      long_task_count: typeof p.long_task_count === 'number' ? p.long_task_count : 0,
      dom_content_loaded_ms: dclMs,
      load_event_ms: loadMs,
      transfer_size_bytes: transferBytes,
    },
  };
}
"""

_AXE_RUN_SCRIPT = """
async (tags) => {
  if (!window.axe || typeof window.axe.run !== 'function') return null;
  const res = await window.axe.run(document, {
    runOnly: { type: 'tag', values: tags },
    resultTypes: ['violations', 'incomplete', 'passes'],
  });
  return {
    axe_version: window.axe.version || null,
    passes_count: (res.passes || []).length,
    incomplete_count: (res.incomplete || []).length,
    violations: (res.violations || []).slice(0, 50).map(v => ({
      id: String(v.id || 'unknown').slice(0, 64),
      impact: String(v.impact || 'moderate').toLowerCase(),
      help: String(v.help || '').slice(0, 240),
      description: String(v.description || '').slice(0, 400),
      helpUrl: String(v.helpUrl || '').slice(0, 240),
      tags: (v.tags || []).slice(0, 10).map(t => String(t).slice(0, 32)),
      nodes_count: (v.nodes || []).length,
      nodes: (v.nodes || []).slice(0, 5).map(n => ({
        target: (n.target || []).slice(0, 4).map(t => String(t).slice(0, 160)),
        html: String(n.html || '').slice(0, 180),
        failureSummary: String(n.failureSummary || '').slice(0, 240),
      })),
    })),
  };
}
"""


def get_axe_script_path() -> Optional[Path]:
    """Locate pinned offline axe.min.js without any external runtime fetch."""
    env_path = os.environ.get("AXE_CORE_JS_PATH", "").strip()
    repo_root = Path(__file__).resolve().parents[2]
    candidates = [
        Path(env_path) if env_path else None,
        Path("/opt/axe-core/axe.min.js"),
        Path(__file__).resolve().parent / "vendor" / "axe.min.js",
        repo_root / "node_modules" / "axe-core" / "axe.min.js",
    ]
    for path in candidates:
        if path and path.is_file():
            return path
    return None


def _load_axe_script() -> Optional[str]:
    global _AXE_SCRIPT_CACHE
    if _AXE_SCRIPT_CACHE is not None:
        return _AXE_SCRIPT_CACHE
    path = get_axe_script_path()
    if not path:
        return None
    _AXE_SCRIPT_CACHE = path.read_text(encoding="utf-8")
    return _AXE_SCRIPT_CACHE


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


async def _run_axe_on_page(page: Any) -> tuple[Optional[Dict[str, Any]], Optional[str]]:
    axe_js = _load_axe_script()
    if not axe_js:
        return None, "Offline axe.min.js bundle not found"
    try:
        await page.evaluate(axe_js)
        result = await page.evaluate(_AXE_RUN_SCRIPT, _AXE_TAGS)
        return result if isinstance(result, dict) else None, None
    except Exception as exc:
        return None, f"{type(exc).__name__}: {str(exc)[:160]}"


async def _safe_close(resource: Any) -> None:
    if resource is None:
        return
    try:
        await resource.close()
    except Exception:
        pass


async def capture_hydrated_snapshot(url: str, config: EngineConfig) -> Optional[Dict[str, Any]]:
    """Capture one bounded hydrated Chromium DOM, CWV PerformanceObserver, and offline axe-core snapshot."""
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
            context = await browser.new_context(viewport={"width": 1440, "height": 900}, bypass_csp=True)
            page = await context.new_page()
            await page.add_init_script(_CWV_INIT_SCRIPT)

            def _on_req(req: Any) -> None:
                host = (urlparse(req.url).hostname or "").lower()
                if host and host not in network_hosts and len(network_hosts) < 100:
                    network_hosts.append(host)

            page.on("request", _on_req)
            resp = await navigate_and_settle(page, url, timeout_ms=25000, settle_ms=1200)
            dom_data = await page.evaluate(_DOM_AND_PERF_SCRIPT)
            axe_results, axe_error = await _run_axe_on_page(page)

            rendered_html = (dom_data.get("rendered_html") or "")[:_MAX_HTML_BYTES]
            resp_headers = {k.lower(): v for k, v in (resp.headers or {}).items()} if resp else {}
            return {
                "status_code": resp.status if resp else None,
                "final_url": dom_data.get("final_url") or url,
                "cache_control": resp_headers.get("cache-control", ""),
                "html_bytes": len(rendered_html.encode("utf-8", errors="ignore")),
                "manifest_href": dom_data.get("manifest_href"),
                "service_worker_registrations": int(dom_data.get("service_worker_registrations") or 0),
                "script_srcs": dom_data.get("script_srcs") or [],
                "network_hosts": network_hosts,
                "links": dom_data.get("links") or [],
                "rendered_html": rendered_html,
                "performance_metrics": dom_data.get("performance_metrics"),
                "axe_results": axe_results,
                "axe_error": axe_error,
            }
    except Exception:
        return None
    finally:
        await _safe_close(context)
        await _safe_close(browser)
