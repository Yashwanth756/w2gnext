import hmac
import secrets
import time
from collections import deque


def random_room_id():
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(8))


def random_token():
    return secrets.token_urlsafe(32)


def constant_time_equal(left, right):
    return hmac.compare_digest(left or "", right or "")


class RateLimiter:
    def __init__(self, limit=20, window_seconds=10):
        self.limit = limit
        self.window_seconds = window_seconds
        self.events = {}

    def allow(self, participant_id):
        now = time.monotonic()
        bucket = self.events.setdefault(participant_id, deque())
        cutoff = now - self.window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.limit:
            return False
        bucket.append(now)
        return True
