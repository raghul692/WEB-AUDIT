"""Budget enforcer with server-side ceilings per scan (fixes depth max & host concurrency)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, Optional


@dataclass
class BudgetLimits:
    """Server-side ceilings per public scan (Table VI defaults; shallow profile overrides depth=3)."""

    max_pages: int = 100
    max_depth: int = 4
    max_requests: int = 500
    max_redirects: int = 5
    max_response_size_mb: int = 5
    wall_clock_timeout_minutes: int = 15
    per_host_concurrency: int = 2
    min_request_interval_ms: int = 500


@dataclass
class BudgetConsumed:
    pages: int = 0
    depth: int = 0
    requests: int = 0
    redirects: int = 0
    response_size_bytes: int = 0
    started_at: Optional[str] = None
    per_host_counts: Dict[str, int] = field(default_factory=dict, repr=False)
    active_host_slots: Dict[str, int] = field(default_factory=dict, repr=False)


class BudgetEnforcer:
    """Enforces resource budgets and ceiling stop conditions for scans."""

    def __init__(self, limits: Optional[BudgetLimits] = None) -> None:
        self.limits = limits or BudgetLimits()
        self.consumed = BudgetConsumed(started_at=datetime.now(timezone.utc).isoformat())

    def check(self) -> bool:
        if self.consumed.pages > self.limits.max_pages:
            return False
        if self.consumed.depth > self.limits.max_depth:
            return False
        if self.consumed.requests > self.limits.max_requests:
            return False
        if self.consumed.redirects > self.limits.max_redirects:
            return False
        if self.consumed.response_size_bytes > self.limits.max_response_size_mb * 1024 * 1024:
            return False
        if any(slots > self.limits.per_host_concurrency for slots in self.consumed.active_host_slots.values()):
            return False
        if self.consumed.started_at:
            started = datetime.fromisoformat(self.consumed.started_at)
            elapsed_minutes = (datetime.now(timezone.utc) - started).total_seconds() / 60
            if elapsed_minutes >= self.limits.wall_clock_timeout_minutes:
                return False
        return True

    def acquire_host_slot(self, host: str) -> bool:
        current = self.consumed.active_host_slots.get(host, 0)
        if current >= self.limits.per_host_concurrency:
            return False
        self.consumed.active_host_slots[host] = current + 1
        return True

    def release_host_slot(self, host: str) -> None:
        current = self.consumed.active_host_slots.get(host, 0)
        self.consumed.active_host_slots[host] = max(0, current - 1)

    def consume(
        self,
        pages: int = 0,
        depth: int = 0,
        requests: int = 0,
        redirects: int = 0,
        response_size_bytes: int = 0,
        host: Optional[str] = None,
    ) -> bool:
        self.consumed.pages += pages
        self.consumed.depth = max(self.consumed.depth, depth)
        self.consumed.requests += requests
        self.consumed.redirects += redirects
        self.consumed.response_size_bytes += response_size_bytes
        if host:
            self.consumed.per_host_counts[host] = self.consumed.per_host_counts.get(host, 0) + 1
        return self.check()

    def exceeded(self) -> bool:
        return not self.check()

    def get_consumed(self) -> Dict:
        return {
            "pages": self.consumed.pages,
            "depth": self.consumed.depth,
            "requests": self.consumed.requests,
            "redirects": self.consumed.redirects,
            "response_size_bytes": self.consumed.response_size_bytes,
            "started_at": self.consumed.started_at,
            "per_host_counts": dict(self.consumed.per_host_counts),
        }

    def to_dict(self) -> Dict:
        return {
            "limits": {
                "max_pages": self.limits.max_pages,
                "max_depth": self.limits.max_depth,
                "max_requests": self.limits.max_requests,
                "max_redirects": self.limits.max_redirects,
                "max_response_size_mb": self.limits.max_response_size_mb,
                "wall_clock_timeout_minutes": self.limits.wall_clock_timeout_minutes,
                "per_host_concurrency": self.limits.per_host_concurrency,
                "min_request_interval_ms": self.limits.min_request_interval_ms,
            },
            "consumed": self.get_consumed(),
        }

    def reset(self) -> None:
        self.consumed = BudgetConsumed(started_at=datetime.now(timezone.utc).isoformat())
