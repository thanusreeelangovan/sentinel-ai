import hashlib
import hmac

from app.core.webhook_security import build_webhook_signature, verify_webhook_signature


def test_builds_sha256_webhook_signature():
    payload = b'{"transaction_id":"txn-1"}'
    secret = "test-secret"
    expected = "sha256=" + hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
    assert build_webhook_signature(payload, secret) == expected


def test_rejects_missing_secret(monkeypatch):
    monkeypatch.delenv("SENTINELAI_WEBHOOK_SECRET", raising=False)
    assert verify_webhook_signature(b"payload", "sha256=anything") is False


def test_rejects_missing_or_invalid_signature(monkeypatch):
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", "test-secret")
    assert verify_webhook_signature(b"payload", None) is False
    assert verify_webhook_signature(b"payload", "sha256=invalid") is False


def test_accepts_valid_signature(monkeypatch):
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", "test-secret")
    payload = b'{"transaction_id":"txn-1"}'
    signature = build_webhook_signature(payload, "test-secret")
    assert verify_webhook_signature(payload, signature) is True
