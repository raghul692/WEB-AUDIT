"""Tests for the budget enforcer."""

import pytest
try:
    from services.orchestrator.app.budget import BudgetEnforcer, BudgetLimits, BudgetConsumed
except ImportError:
    from app.budget import BudgetEnforcer, BudgetLimits, BudgetConsumed  # type: ignore


class TestBudgetEnforcer:
    """Tests for BudgetEnforcer."""

    def setup_method(self):
        self.limits = BudgetLimits(
            max_pages=10,
            max_depth=3,
            max_requests=100,
            max_redirects=3,
            max_response_size_mb=1,
            wall_clock_timeout_minutes=60,
            per_host_concurrency=2
        )
        self.enforcer = BudgetEnforcer(self.limits)

    def test_within_budget(self):
        """Initially, budget should be within limits."""
        assert self.enforcer.check() is True
        assert self.enforcer.exceeded() is False

    def test_consume_pages(self):
        """Consuming pages should track correctly."""
        result = self.enforcer.consume(pages=5)
        assert result is True
        assert self.enforcer.consumed.pages == 5

    def test_exceed_max_pages(self):
        """Exceeding max_pages should trigger budget exceeded."""
        self.enforcer.consume(pages=10)  # At limit
        assert self.enforcer.check() is True  # At limit is OK
        self.enforcer.consume(pages=1)  # Over limit
        assert self.enforcer.exceeded() is True

    def test_exceed_max_requests(self):
        """Exceeding max_requests should trigger budget exceeded."""
        self.enforcer.consume(requests=100)
        assert self.enforcer.check() is True
        self.enforcer.consume(requests=1)
        assert self.enforcer.exceeded() is True

    def test_exceed_max_redirects(self):
        """Exceeding max_redirects should trigger budget exceeded."""
        self.enforcer.consume(redirects=3)
        assert self.enforcer.check() is True
        self.enforcer.consume(redirects=1)
        assert self.enforcer.exceeded() is True

    def test_exceed_response_size(self):
        """Exceeding max_response_size should trigger budget exceeded."""
        # 1 MB = 1024 * 1024 bytes
        self.enforcer.consume(response_size_bytes=1024 * 1024)
        assert self.enforcer.check() is True
        self.enforcer.consume(response_size_bytes=1)
        assert self.enforcer.exceeded() is True

    def test_get_consumed(self):
        """get_consumed should return a dict with all consumption metrics."""
        self.enforcer.consume(pages=3, requests=50, redirects=1, response_size_bytes=1024)
        consumed = self.enforcer.get_consumed()
        assert consumed["pages"] == 3
        assert consumed["requests"] == 50
        assert consumed["redirects"] == 1
        assert consumed["response_size_bytes"] == 1024
        assert "started_at" in consumed

    def test_to_dict(self):
        """to_dict should return limits and consumed."""
        result = self.enforcer.to_dict()
        assert "limits" in result
        assert "consumed" in result
        assert result["limits"]["max_pages"] == 10
        assert result["limits"]["max_depth"] == 3

    def test_default_limits(self):
        """Default limits should match the specification."""
        enforcer = BudgetEnforcer(BudgetLimits())
        assert enforcer.limits.max_pages == 100
        assert enforcer.limits.max_depth == 4
        assert enforcer.limits.max_requests == 500
        assert enforcer.limits.max_redirects == 5
        assert enforcer.limits.max_response_size_mb == 5
        assert enforcer.limits.wall_clock_timeout_minutes == 15
        assert enforcer.limits.per_host_concurrency == 2