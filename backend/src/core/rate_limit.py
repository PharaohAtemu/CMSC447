"""Small in-memory sliding-window rate limiter.

Good enough for a single uvicorn process. With several workers/replicas each
process counts separately -- move the counters to Redis (or the proxy) if you
scale out. Per-user limits on link issuing do NOT use this: they are counted
in the database (one_time_tokens.created_at) and so hold across processes and
restarts.

No locking is needed: `allow` has no `await`, so it runs atomically on the
event loop.
"""

import time
from collections import defaultdict, deque


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int, window_seconds: float) -> bool:
        """Record a hit and return True if it is within `limit` per window."""
        now = time.monotonic()
        hits = self._hits[key]
        while hits and now - hits[0] > window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            return False
        hits.append(now)
        return True

    def prune(self, max_age_seconds: float = 3600) -> None:
        """Drop keys with no recent hits so the dict can't grow forever."""
        now = time.monotonic()
        stale = [
            key
            for key, hits in self._hits.items()
            if not hits or now - hits[-1] > max_age_seconds
        ]
        for key in stale:
            del self._hits[key]


limiter = SlidingWindowLimiter()
