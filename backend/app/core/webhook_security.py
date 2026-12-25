"""HMAC verification for server-to-server payment event webhooks."""

import hashlib
import hmac
import os


def build_webhook_signature(payload: bytes, secret: str) -> str:
    """Return the canonical signature expected in X-Sentinel-Signature."""
    digest = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_webhook_signature(payload: bytes, signature: str | None) -> bool:
    """Fail closed when no secret is configured or the signature is invalid."""
    secret = os.getenv("SENTINELAI_WEBHOOK_SECRET", "")
    if not secret or not signature:
        return False
    expected = build_webhook_signature(payload, secret)
    return hmac.compare_digest(expected, signature.strip())
