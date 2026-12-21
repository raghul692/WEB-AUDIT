"""Standardized Engine Adapters for Website Audit (IEEE Spec v1.1).

All engines implement the EngineAdapter contract:
- validate_config: Validate engine configuration
- plan: Plan bounded execution against a target
- execute: Execute real deterministic observations
- normalize: Normalize raw results into spec-compliant Finding objects
- cancellation: Cooperative job cancellation hook
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional, Set
from uuid import UUID


@dataclass
class EngineConfig:
    """Engine execution configuration and resource bounds."""
    engine: str
    enabled: bool = True
    mode: str = "public"
    timeout_seconds: int = 120
    max_pages: int = 100
    max_depth: int = 4
    max_requests: int = 500
    max_redirects: int = 5
    custom_headers: Optional[Dict[str, str]] = None
    allowed_ports: Optional[Set[int]] = None
    allow_local_hosts: Optional[Set[str]] = None
    discovered_urls: List[str] = field(default_factory=list)
    integration_context: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Plan:
    """Bounded execution plan for an engine."""
    engine: str
    target_url: str
    scope_patterns: List[str]
    config: EngineConfig
    estimated_pages: int
    estimated_duration_seconds: int
    work_items: List[str] = field(default_factory=list)


@dataclass
class CheckResult:
    """Normalized check outcome for coverage calculation."""
    rule_id: str
    category: str
    state: str  # planned, running, passed, failed, skipped, not_applicable, not_tested
    reason: Optional[str] = None


@dataclass
class RawResult:
    """Raw execution result from an engine."""
    engine: str
    target_url: str
    status: str  # completed, failed, skipped, not_applicable, not_tested
    data: Any
    errors: List[str]
    started_at: datetime
    completed_at: datetime
    duration_seconds: float
    engine_version: str = "1.0.0"
    rule_pack_digest: str = "sha256:v1.0.0"
    checks: List[CheckResult] = field(default_factory=list)


@dataclass
class Finding:
    """Normalized finding adhering strictly to Spec Appendix A taxonomy."""
    engine: str
    rule_id: str
    rule_version: str
    severity: str  # critical, high, medium, low, informational
    confidence: str  # high, medium, low
    verification: str  # confirmed, likely, potential, not_reproducible, not_tested, not_applicable
    title: str
    description: str
    recommendation: Optional[str]
    target_url: str
    evidence: Optional[dict]
    coverage_completed: bool
    category: str = "security"
    affected_asset: str = ""
    location_pointer: str = ""
    confidence_rationale: str = ""
    engine_version: str = "1.0.0"

    def __post_init__(self) -> None:
        if self.verification == "passed":
            raise ValueError("Finding verification state cannot be 'passed' per spec taxonomy.")
        if not self.affected_asset:
            self.affected_asset = self.target_url


class EngineAdapter(ABC):
    """Abstract base class for all 15 audit engine adapters."""

    def __init__(self, config: EngineConfig):
        self.config = config
        self.engine_name = config.engine
        self._cancelled_jobs: Set[UUID] = set()

    @abstractmethod
    async def validate_config(self, config: Dict[str, Any]) -> bool:
        """Validate engine configuration before execution."""

    @abstractmethod
    async def plan(self, target_url: str, scope_patterns: List[str]) -> Plan:
        """Create a bounded execution plan for the target."""

    @abstractmethod
    async def execute(self, plan: Plan) -> RawResult:
        """Execute the engine plan."""

    @abstractmethod
    async def normalize(self, raw: RawResult) -> List[Finding]:
        """Normalize raw results into Finding objects."""

    async def cancellation(self, job_id: UUID) -> bool:
        """Record cooperative cancellation for a job."""
        self._cancelled_jobs.add(job_id)
        return True

    def is_cancelled(self, job_id: Optional[UUID] = None) -> bool:
        if job_id is not None:
            return job_id in self._cancelled_jobs
        return bool(self._cancelled_jobs)

    @property
    def name(self) -> str:
        return self.engine_name

    @property
    def version(self) -> str:
        return "1.0.0"

    def build_client_kwargs(self) -> Dict[str, Any]:
        """Return SSRF-safe client configuration propagated from EngineConfig."""
        return {
            "max_redirects": self.config.max_redirects,
            "allowed_ports": self.config.allowed_ports,
            "allow_local_hosts": self.config.allow_local_hosts,
        }
