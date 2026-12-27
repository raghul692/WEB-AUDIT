"""Canonical 15+ Engine Metadata Catalog with Mode Compatibility & Pinned Digests."""

from __future__ import annotations

ENGINE_CATALOG = [
    {"id": "01", "name": "zap_nuclei", "label": "Passive security & exposure signatures", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:zap-nuclei-curated-v1"},
    {"id": "02", "name": "browser", "label": "Frontend, browser & interaction", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:playwright-browser-v1"},
    {"id": "03", "name": "backend_runtime", "label": "Backend runtime & app behavior", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:backend-runtime-v1"},
    {"id": "04", "name": "deep_audit", "label": "API discovery & contract testing (OpenAPI 3.2.1)", "modes": ["deep"], "version": "1.0.0", "digest": "sha256:openapi-contract-v1"},
    {"id": "05", "name": "deep_audit", "label": "Database security & RLS metadata", "modes": ["deep"], "version": "1.0.0", "digest": "sha256:db-catalog-ro-v1"},
    {"id": "06", "name": "lighthouse", "label": "Chromium Lab Core Web Vitals (PerformanceObserver)", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:lighthouse-lab-v1"},
    {"id": "07", "name": "seo", "label": "SEO & indexability conflict matrix", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:seo-matrix-v1"},
    {"id": "08", "name": "axe", "label": "Accessibility (offline axe-core + manual prompts)", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:axe-core-v1"},
    {"id": "09", "name": "content_trust", "label": "Content quality & trust (advisory)", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:content-trust-v1"},
    {"id": "10", "name": "browser", "label": "Mobile experience viewports", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:mobile-viewport-v1"},
    {"id": "11", "name": "compatibility", "label": "Cross-browser matrix (Chromium/Firefox/WebKit)", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:cross-browser-v1"},
    {"id": "12", "name": "pwa", "label": "Progressive Web App classifier", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:pwa-classifier-v1"},
    {"id": "13", "name": "dns_tls", "label": "Infrastructure, DNS, CAA & TLS", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:dns-tls-v1"},
    {"id": "14", "name": "reliability", "label": "Reliability, routing & custom 404", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:reliability-v1"},
    {"id": "15", "name": "privacy", "label": "Privacy, cookies & third-party trackers", "modes": ["public", "deep"], "version": "1.0.0", "digest": "sha256:privacy-signals-v1"},
    {"id": "16", "name": "cloud_iac", "label": "Cloud & IaC export analyzer", "modes": ["deep"], "version": "1.0.0", "digest": "sha256:cloud-iac-v1"},
]
