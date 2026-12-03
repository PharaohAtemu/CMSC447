# """In-memory sliding-window limiter with a controllable clock."""
#
# from types import SimpleNamespace
#
# import pytest
#
# from src.core import rate_limit
# from src.core.rate_limit import SlidingWindowLimiter
#
#
# @pytest.fixture
# def clock(monkeypatch):
#     now = [1000.0]
#     monkeypatch.setattr(rate_limit, "time", SimpleNamespace(monotonic=lambda: now[0]))
#     return now
#
#
# def test_allows_up_to_the_limit_then_blocks(clock):
#     limiter = SlidingWindowLimiter()
#     assert [limiter.allow("k", 3, 60) for _ in range(5)] == [
#         True,
#         True,
#         True,
#         False,
#         False,
#     ]
#
#
# def test_window_slides(clock):
#     limiter = SlidingWindowLimiter()
#     for offset in (0, 10, 20):
#         clock[0] = 1000 + offset
#         assert limiter.allow("k", 3, 30)
#     clock[0] = 1025
#     assert not limiter.allow("k", 3, 30)  # all three hits still inside the window
#     clock[0] = 1031
#     assert limiter.allow("k", 3, 30)  # the first hit (t=1000) has expired
#     assert not limiter.allow("k", 3, 30)
#
#
# def test_blocked_attempts_do_not_extend_the_block(clock):
#     limiter = SlidingWindowLimiter()
#     assert limiter.allow("k", 1, 10)
#     clock[0] = 1005
#     assert not limiter.allow("k", 1, 10)  # rejected, not recorded
#     clock[0] = 1011
#     assert limiter.allow("k", 1, 10)
#
#
# def test_keys_are_independent(clock):
#     limiter = SlidingWindowLimiter()
#     assert limiter.allow("a", 1, 60)
#     assert not limiter.allow("a", 1, 60)
#     assert limiter.allow("b", 1, 60)
#
#
# def test_zero_limit_never_allows(clock):
#     assert SlidingWindowLimiter().allow("k", 0, 60) is False
#
#
# def test_prune_drops_idle_keys_and_keeps_active_ones(clock):
#     limiter = SlidingWindowLimiter()
#     limiter.allow("old", 5, 60)
#     clock[0] = 1000 + 4000
#     limiter.allow("fresh", 5, 60)
#     limiter.prune(max_age_seconds=3600)
#     assert "old" not in limiter._hits
#     assert "fresh" in limiter._hits
