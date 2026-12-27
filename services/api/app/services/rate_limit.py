"""Sliding-window rate limiter with atomic Redis backend and test/transient in-memory fallback."""

from __future__ import annotations

import logging
import threading
import time
import uuid
from collections import defaultdict, deque
from typing import Any, Optional

from fastapi import HTTPException, status

from app.core.config import settings

logger = logging.getLogger("website-audit.rate_limit")

_LOCK = threading.Lock()
_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_REDIS_CLIENT: Any = None
_REDIS_INIT_FAILED = False

# Atomic sliding-window check in Redis sorted set:
# KEYS[1] = rate-limit key, ARGV[1] = now_ms, ARGV[2] = window_ms, ARGV[3] = max_requests, ARGV[4] = unique_member
# Returns {1, 0} if allowed, or {0, retry_after_seconds} if rate-limited.
_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now_ms - window_ms

redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= limit then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    local retry_sec = 1
    if oldest[2] ~= nil then
        local elapsed_ms = now_ms - tonumber(oldest[2])
        local rem_ms = window_ms - elapsed_ms
        if rem_ms > 0 then
            retry_sec = math.ceil(rem_ms / 1000)
        end
    end
    return {0, retry_sec}
end

redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms)
return {1, 0}
"""


def _get_redis_client() -> Any:
    global _REDIS_CLIENT, _REDIS_INIT_FAILED
    if _REDIS_CLIENT is not None:
        return _REDIS_CLIENT
    if _REDIS_INIT_FAILED:
        return None
    if not settings.redis_url:
        return None
    try:
        import redis  # type: ignore[import-untyped]

        _REDIS_CLIENT = redis.Redis.from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=1.0,
            socket_timeout=1.0,
            retry_on_timeout=False,
            health_check_interval=30,
        )
        return _REDIS_CLIENT
    except Exception as exc:
        _REDIS_INIT_FAILED = True
        logger.warning("Redis rate limiter unavailable (%s); falling back to in-memory limiter.", type(exc).__name__)
        return None


def _check_memory_limit(key: str, max_requests: int, window_seconds: int) -> None:
    now = time.monotonic()
    cutoff = now - window_seconds
    with _LOCK:
        bucket = _BUCKETS[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please retry later.",
                headers={"Retry-After": str(retry_after)},
            )
        bucket.append(now)


def check_rate_limit(
    key: str,
    max_requests: int,
    window_seconds: int,
    *,
    redis_client: Optional[Any] = None,
) -> None:
    """Raise HTTP 429 with Retry-After when key exceeds max_requests inside window_seconds."""
    client = redis_client
    if client is None and settings.app_env.strip().lower() != "test":
        client = _get_redis_client()

    if client is not None:
        try:
            now_ms = int(time.time() * 1000)
            window_ms = max(1, int(window_seconds)) * 1000
            member = f"{now_ms}:{uuid.uuid4().hex[:12]}"
            res = client.eval(_SLIDING_WINDOW_LUA, 1, f"wa:rl:{key}", now_ms, window_ms, max_requests, member)
            allowed = int(res[0]) == 1
            retry_after = max(1, int(res[1])) if len(res) > 1 else 1
            if not allowed:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please retry later.",
                    headers={"Retry-After": str(retry_after)},
                )
            return
        except HTTPException:
            raise
        except Exception as exc:
            logger.warning("Redis rate-limit eval failed (%s); using bounded fallback.", type(exc).__name__)

    _check_memory_limit(key, max_requests, window_seconds)


def reset_rate_limits() -> None:
    """Reset in-process rate-limit buckets (used by automated tests)."""
    with _LOCK:
        _BUCKETS.clear()
