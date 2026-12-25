"""Timestamped HMAC verification for server-to-server payment event webhooks."""

import hashlib
import hmac
import os
import time

MAX_WEBHOOK_AGE_SECONDS = 300


def build_webhook_signature(payload: bytes, secret: str, timestamp: str) -> str:
    """Sign the timestamp and raw body to prevent simple replay attacks."""
    signed_payload = timestamp.encode("utf-8") + b"." + payload
    digest = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_webhook_signature(
    payload: bytes, signature: str | None, timestamp: str | None
) -> bool:
    """Fail closed on missing configuration, stale timestamps or bad signatures."""
    secret = os.getenv("SENTINELAI_WEBHOOK_SECRET", "")
    if not secret or not signature or not timestamp:
        return False
    try:
        event_time = int(timestamp)
    except (TypeError, ValueError):
        return False
    if abs(int(time.time()) - event_time) > MAX_WEBHOOK_AGE_SECONDS:
        return False
    expected = build_webhook_signature(payload, secret, timestamp)
    return hmac.compare_digest(expected, signature.strip())
