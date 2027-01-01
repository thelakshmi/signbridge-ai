"""Small in-process sliding-window rate limiter for expensive endpoints.

This is intentionally dependency-free and per-instance: it protects a single
API process from abuse. If the API is ever scaled to multiple instances, swap
the store for a shared one (e.g. Redis).
"""

from __future__ import annotations

import os
import threading
import time
from collections import deque

DEFAULT_MAX_REQUESTS = 5
DEFAULT_WINDOW_SECONDS = 600  # 10 minutes


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.getenv(name, str(default))))
    except ValueError:
        return default


class SlidingWindowRateLimiter:
    """Allows at most `limit` hits per key within any `window_seconds` span."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = {}

    def check(self, key: str, *, limit: int, window_seconds: int, now: float | None = None) -> tuple[bool, float]:
        """Record a hit if allowed. Returns (allowed, retry_after_seconds)."""
        current = time.monotonic() if now is None else now
        cutoff = current - window_seconds
        with self._lock:
            queue = self._hits.setdefault(key, deque())
            while queue and queue[0] <= cutoff:
                queue.popleft()
            if len(queue) >= limit:
                return False, max(0.0, queue[0] + window_seconds - current)
            queue.append(current)
            return True, 0.0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


def check_process_rate_limit(key: str) -> tuple[bool, float]:
    """Check the /process-youtube quota for a client key (e.g. IP address)."""
    limit = _env_int("PROCESS_RATE_LIMIT_MAX", DEFAULT_MAX_REQUESTS)
    window_seconds = _env_int("PROCESS_RATE_LIMIT_WINDOW_SECONDS", DEFAULT_WINDOW_SECONDS)
    return rate_limiter.check(key, limit=limit, window_seconds=window_seconds)
