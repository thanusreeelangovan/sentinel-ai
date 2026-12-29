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


# Endpoint-level tests use the shared PostgreSQL-backed TestClient fixture.
import json
import uuid

from app.ml.baseline import load_training_transactions
from sqlalchemy import func, select
from app.models.audit_log import AuditLog
from app.models.risk_assessment import RiskAssessment
from app.models.rule_event import RuleEvent


def _signed_headers(payload: bytes, secret: str, timestamp: str | None = None):
    signed_at = timestamp or str(int(time.time()))
    return {
        "X-Sentinel-Timestamp": signed_at,
        "X-Sentinel-Signature": build_webhook_signature(payload, secret, signed_at),
        "Content-Type": "application/json",
    }


def test_incoming_webhook_fails_closed_when_secret_is_missing(client, monkeypatch):
    monkeypatch.delenv("SENTINELAI_WEBHOOK_SECRET", raising=False)
    response = client.post(
        "/webhooks/transactions/incoming",
        content=b"{}",
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "Incoming transaction webhook is not configured"


def test_incoming_webhook_rejects_invalid_signature(client, monkeypatch):
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", "test-secret")
    response = client.post(
        "/webhooks/transactions/incoming",
        content=b"{}",
        headers={
            "X-Sentinel-Timestamp": str(int(time.time())),
            "X-Sentinel-Signature": "sha256=invalid",
            "Content-Type": "application/json",
        },
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid webhook signature"


def test_incoming_webhook_rejects_invalid_signed_payload(client, monkeypatch):
    secret = "test-secret"
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", secret)
    body = b'{"transaction_id":"missing-required-fields"}'
    response = client.post(
        "/webhooks/transactions/incoming",
        content=body,
        headers=_signed_headers(body, secret),
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "Invalid transaction event payload"


def test_incoming_webhook_persists_decision_and_is_idempotent(client, monkeypatch):
    secret = "test-secret"
    monkeypatch.setenv("SENTINELAI_WEBHOOK_SECRET", secret)
    payload = load_training_transactions()[0]
    payload["transaction_id"] = f"TXN_WEBHOOK_{uuid.uuid4().hex}"
    payload["user_id"] = f"USR_WEBHOOK_{uuid.uuid4().hex}"
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    headers = _signed_headers(body, secret)

    first = client.post(
        "/webhooks/transactions/incoming",
        content=body,
        headers=headers,
    )
    assert first.status_code == 200
    first_result = first.json()
    assert first_result["transaction_id"] == payload["transaction_id"]
    assert first_result["duplicate"] is False
    assert first_result["provider_enforcement_required"] is True
    assert first_result["action"] in {
        "ALLOW_CREDIT",
        "HOLD_FOR_REVIEW",
        "REJECT_OR_HOLD_BEFORE_CREDIT",
    }

    from app.db.session import get_session_factory

    db = get_session_factory()()
    try:
        rule_events_before_retry = db.scalar(
            select(func.count()).select_from(RuleEvent).where(
                RuleEvent.transaction_id == payload["transaction_id"]
            )
        )
    finally:
        db.close()

    retry = client.post(
        "/webhooks/transactions/incoming",
        content=body,
        headers=headers,
    )
    assert retry.status_code == 200
    retry_result = retry.json()
    assert retry_result["duplicate"] is True
    assert retry_result["decision"] == first_result["decision"]
    assert retry_result["risk_score"] == first_result["risk_score"]

    # A retry must return the stored result, not persist another assessment,
    # audit event or set of triggered rule events.
    db = get_session_factory()()
    try:
        assessment_count = db.scalar(
            select(func.count()).select_from(RiskAssessment).where(
                RiskAssessment.transaction_id == payload["transaction_id"]
            )
        )
        audit_count = db.scalar(
            select(func.count()).select_from(AuditLog).where(
                AuditLog.transaction_id == payload["transaction_id"],
                AuditLog.event_type == "EVALUATION",
            )
        )
        rule_event_count = db.scalar(
            select(func.count()).select_from(RuleEvent).where(
                RuleEvent.transaction_id == payload["transaction_id"]
            )
        )
        assert assessment_count == 1
        assert audit_count == 1
        assert rule_event_count == rule_events_before_retry
    finally:
        db.close()
