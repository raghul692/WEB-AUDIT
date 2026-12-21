"""Website Audit Engines Registry (All 15 Spec Engines)."""

from workers.engines.http_headers_engine import HttpHeadersEngine
from workers.engines.browser_engine import BrowserEngine
from workers.engines.lighthouse_engine import LighthouseEngine
from workers.engines.seo_engine import SeoEngine
from workers.engines.axe_engine import AxeEngine
from workers.engines.crawler_engine import CrawlerEngine
from workers.engines.dns_tls_engine import DnsTlsEngine
from workers.engines.backend_runtime_engine import BackendRuntimeEngine
from workers.engines.reliability_engine import ReliabilityEngine
from workers.engines.privacy_engine import PrivacyEngine
from workers.engines.content_trust_engine import ContentTrustEngine
from workers.engines.pwa_engine import PwaEngine
from workers.engines.compatibility_engine import CompatibilityEngine
from workers.engines.zap_nuclei_engine import ZapNucleiEngine
from workers.engines.deep_audit_engines import DeepAuditEngine
from workers.engines.cloud_iac_engine import CloudIaCEngine

ENGINE_REGISTRY = {
    "http_headers": HttpHeadersEngine,
    "browser": BrowserEngine,
    "lighthouse": LighthouseEngine,
    "seo": SeoEngine,
    "axe": AxeEngine,
    "crawler": CrawlerEngine,
    "dns_tls": DnsTlsEngine,
    "backend_runtime": BackendRuntimeEngine,
    "reliability": ReliabilityEngine,
    "privacy": PrivacyEngine,
    "content_trust": ContentTrustEngine,
    "pwa": PwaEngine,
    "compatibility": CompatibilityEngine,
    "zap_nuclei": ZapNucleiEngine,
    "deep_audit": DeepAuditEngine,
    "cloud_iac": CloudIaCEngine,
}

PUBLIC_DEFAULT_ENGINES = [
    "crawler",
    "http_headers",
    "dns_tls",
    "backend_runtime",
    "browser",
    "lighthouse",
    "seo",
    "axe",
    "reliability",
    "privacy",
    "content_trust",
    "pwa",
    "compatibility",
    "zap_nuclei",
]


def get_engine(name, config):
    """Get an engine instance by name."""
    engine_class = ENGINE_REGISTRY.get(name)
    if engine_class:
        return engine_class(config)
    raise ValueError(f"Unknown engine: {name}")


def list_engines():
    """List all 15 registered engine names."""
    return list(ENGINE_REGISTRY.keys())
