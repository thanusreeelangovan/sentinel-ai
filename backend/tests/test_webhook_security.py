import hashlib
import hmac
import time

from app.core.webhook_security import build_webhook_signature, verify_webhook_signature


def test_builds_timestamped_sha256_webhook_signature():
    payload = b'{"transaction_id":"txn-1"}'
    secret = "test-secret"
    timestamp = str(int(time.time()))
    expected = "sha256=" + hmac.new(
        secret.encode(), timestamp.encode() + b"." + payload, hashlib.sha256
    ).hexdigest()
    assert build_webhook_signature(payload, secret, timestamp) == expected


def test_rejects_missing_secret(monkeypatch):
    monkeypatch.delenv("SENTINELAI_WEBHOOK_SECRET", raising=False)
    assert verify_webhook_signature(b"payload", "sha256=anything", str(int(time.time()))) is False


def test_rejects_missing_or_invalid_signature(monkeypatch):
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", "test-secret")
    timestamp = str(int(time.time()))
    assert verify_webhook_signature(b"payload", None, timestamp) is False
    assert verify_webhook_signature(b"payload", "sha256=invalid", timestamp) is False


def test_rejects_stale_or_invalid_timestamp(monkeypatch):
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", "test-secret")
    assert verify_webhook_signature(b"payload", "sha256=anything", "not-a-timestamp") is False
    stale = str(int(time.time()) - 600)
    signature = build_webhook_signature(b"payload", "test-secret", stale)
    assert verify_webhook_signature(b"payload", signature, stale) is False


def test_accepts_valid_fresh_signature(monkeypatch):
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", "test-secret")
    payload = b'{"transaction_id":"txn-1"}'
    timestamp = str(int(time.time()))
    signature = build_webhook_signature(payload, "test-secret", timestamp)
    assert verify_webhook_signature(payload, signature, timestamp) is True
