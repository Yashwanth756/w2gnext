from app.security import RateLimiter, random_room_id, random_token


def test_random_ids_are_expected_shape():
    room_id = random_room_id()
    assert len(room_id) == 8
    assert set(room_id) <= set("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
    assert len(random_token()) >= 40


def test_rate_limiter_blocks_after_limit():
    limiter = RateLimiter(limit=2, window_seconds=1)
    assert limiter.allow("p")
    assert limiter.allow("p")
    assert not limiter.allow("p")
