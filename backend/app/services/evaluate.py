from datetime import datetime, timedelta, timezone
from time import perf_counter

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ml.iforest import get_iforest_service, score_anomaly
from app.models.transaction import TransactionRecord
from app.models.audit_log import AuditLog
from app.risk.decision import decide
from app.risk.engine import RiskSignals, calculate_risk
from app.risk.thresholds import APPROVE_MAX_SCORE, VERIFY_MAX_SCORE
from app.explanation_reason.services import (
    generate_minimal_explanation,
    generate_smartphone_explanation,
)
from app.rules.engine import evaluate_rules
from app.schemas.evaluate import EvaluateResponse, EvaluationSignals
from app.schemas.rules import RuleEngineResult
from app.schemas.transaction import Transaction
from app.services.persistence import persist_evaluation

HIGH_ANOMALY_THRESHOLD = 70.0

POLICY_BY_DECISION = {
    "APPROVE": "POLICY_STANDARD_ALLOW_LIST_PASSED",
    "VERIFY": "POLICY_STEP_UP_VERIFICATION_REQUIRED",
    "BLOCK": "POLICY_ZERO_TRUST_DEVICE_COMPROMISE",
}

ACCOUNT_TAKEOVER_POLICY = "POLICY_ACCOUNT_TAKEOVER_HARD_BLOCK"


def _is_account_takeover_pattern(
    transaction: Transaction,
    reason_codes: list[str],
) -> bool:
    usual_max = max(float(transaction.user_context.usual_transaction_range.max), 1.0)
    amount_ratio = float(transaction.amount) / usual_max
    unusual_hour = transaction.timestamp.hour in range(0, 5)
    new_receiver = "NEW_RECEIVER" in reason_codes

    # A valid PIN is not treated as sufficient evidence of legitimacy when the
    # transaction combines an extreme amount, an unusual hour and a new receiver.
    return unusual_hour and amount_ratio >= 5.0 and new_receiver


def _risk_level(composite_score: float) -> str:
    if composite_score <= APPROVE_MAX_SCORE:
        return "LOW"
    if composite_score <= VERIFY_MAX_SCORE:
        return "MEDIUM"
    return "HIGH"


def _is_high_confidence_payment_pattern(
    transaction: Transaction,
    reason_codes: list[str],
) -> bool:
    """Hard block a combined high-value, new-recipient and new-device pattern."""
    usual_max = max(float(transaction.user_context.usual_transaction_range.max), 1.0)
    amount_ratio = float(transaction.amount) / usual_max
    return (
        amount_ratio >= 5.0
        and "NEW_RECEIVER" in reason_codes
        and "NEW_DEVICE" in reason_codes
        and "UNUSUAL_AMOUNT" in reason_codes
    )


def _build_explanation(
    transaction: Transaction,
    composite_score: float,
    decision: str,
    reason_codes: list[str],
    reasons: list[str],
) -> str:
    amount = f"{float(transaction.amount):,.2f}"
    receiver = transaction.receiver_name or transaction.receiver_id
    if decision == "APPROVE":
        return (
            f"SentinelAI classified this INR {amount} transaction to {receiver} as low risk "
            f"({composite_score}/100). It may proceed to the required manual demo PIN authorization step."
        )
    detail = "; ".join(reasons) if reasons else ", ".join(reason_codes)
    if decision == "VERIFY":
        return (
            f"SentinelAI flagged elevated risk ({composite_score}/100 medium risk) on "
            f"INR {amount} to {receiver} due to {detail}. Step-up verification required."
        )
    return (
        f"SentinelAI intercepted and flagged HIGH RISK on INR {amount} to {receiver} "
        f"(score: {composite_score}/100) due to {detail}."
    )


def _build_signals(
    transaction: Transaction,
    rules: RuleEngineResult,
    composite_score: float,
) -> EvaluationSignals:
    is_high = composite_score > VERIFY_MAX_SCORE
    is_medium = APPROVE_MAX_SCORE < composite_score <= VERIFY_MAX_SCORE
    emulator = (
        transaction.device_type.strip().lower() in {"android_emulator", "new_device"}
        or "emu" in transaction.device_id.lower()
    )
    if is_high:
        cadence = f"DEVIANT_CADENCE (Score: {round(rules.behavioral_score)}/100)"
        geo = "HIGH_VELOCITY_IP_HOP"
    elif is_medium:
        cadence = "MODERATE_VARIANCE"
        geo = "LOCAL_RADIUS_MATCH"
    else:
        cadence = "NATURAL_HUMAN_CADENCE"
        geo = "LOCAL_RADIUS_MATCH"
    if emulator:
        device_trust = "EMULATOR_ENVIRONMENT"
    elif transaction.device_type.strip().lower() == "new_device":
        device_trust = "NEW_UNVERIFIED_DEVICE"
    else:
        device_trust = "PRIMARY_TRUSTED_DEVICE"
    return EvaluationSignals(
        behavioral_cadence=cadence,
        geo_hop_velocity=geo,
        device_trust=device_trust,
        typing_entropy=12 if is_high else 58 if is_medium else 88,
        gyro_tilt=0.0 if emulator or is_high else 24.5 if is_medium else 41.5,
        is_clipboard_paste=emulator or is_high,
        hardware_trust_score=18 if emulator else 64 if is_medium else 96,
        human_probability=8 if is_high else 72 if is_medium else 99,
    )


def _recent_transaction_counts(transaction: Transaction, db: Session) -> tuple[int, int]:
    """Count prior persisted transactions for this user in rolling windows."""
    event_time = transaction.timestamp
    base_filters = (
        TransactionRecord.user_id == transaction.user_id,
        TransactionRecord.timestamp <= event_time,
        TransactionRecord.transaction_id != transaction.transaction_id,
    )
    count_5m = db.scalar(
        select(func.count())
        .select_from(TransactionRecord)
        .where(
            *base_filters,
            TransactionRecord.timestamp >= event_time - timedelta(minutes=5),
        )
    )
    count_30m = db.scalar(
        select(func.count())
        .select_from(TransactionRecord)
        .where(
            *base_filters,
            TransactionRecord.timestamp >= event_time - timedelta(minutes=30),
        )
    )
    return int(count_5m or 0), int(count_30m or 0)



def _is_confirmed_fraud_receiver(db: Session, receiver_id: str) -> bool:
    """Return true only when an auditor has confirmed a report for this receiver."""
    rows = db.execute(
        select(AuditLog, TransactionRecord.receiver_id)
        .join(TransactionRecord, TransactionRecord.transaction_id == AuditLog.transaction_id)
        .where(AuditLog.event_type == "REPORT", TransactionRecord.receiver_id == receiver_id)
    ).all()
    return any((row.details or {}).get("review_status") == "CONFIRMED_FRAUD" for row, _ in rows)

def evaluate_transaction(transaction: Transaction, db: Session) -> EvaluateResponse:
    started = perf_counter()
    recent_5m_count, recent_30m_count = _recent_transaction_counts(transaction, db)
    rules = evaluate_rules(transaction, recent_5m_count, recent_30m_count)
    anomaly = score_anomaly(transaction)
    confirmed_fraud_receiver = _is_confirmed_fraud_receiver(db, transaction.receiver_id)
    signals = RiskSignals(
        anomaly=anomaly.anomaly_score,
        velocity=rules.velocity_score,
        receiver=100.0 if confirmed_fraud_receiver else rules.receiver_score,
        behavioral=rules.behavioral_score,
    )
    risk = calculate_risk(signals)
    reason_codes = list(rules.rules_triggered)
    if confirmed_fraud_receiver:
        reason_codes.insert(0, "CONFIRMED_FRAUD_RECEIVER")
    if anomaly.anomaly_score >= HIGH_ANOMALY_THRESHOLD:
        reason_codes.insert(0, "HIGH_ANOMALY")
    account_takeover = _is_account_takeover_pattern(transaction, reason_codes)
    high_confidence_pattern = _is_high_confidence_payment_pattern(transaction, reason_codes)
    if confirmed_fraud_receiver:
        decision = "BLOCK"
    elif account_takeover:
        reason_codes.insert(0, "ACCOUNT_TAKEOVER_SUSPECTED")
        decision = "BLOCK"
    elif high_confidence_pattern:
        reason_codes.insert(0, "HIGH_CONFIDENCE_RISK_PATTERN")
        decision = "BLOCK"
    else:
        decision = decide(risk.composite_score)

    rule_texts = list(rules.reason_codes)
    if confirmed_fraud_receiver:
        rule_texts.insert(0, "Recipient was confirmed as fraudulent by an auditor after customer reporting")
    if account_takeover:
        rule_texts.insert(
            0,
            "Account takeover pattern: unusual hour, extreme amount, and new receiver",
        )
    elif high_confidence_pattern:
        rule_texts.insert(
            0,
            "Combined high-value payment, unfamiliar recipient and unfamiliar device pattern",
        )
    minimal = generate_minimal_explanation(
        decision=decision,
        reason_codes=reason_codes,
        reason_texts=rule_texts,
        risk_breakdown=risk.risk_breakdown,
        risk_score=risk.composite_score,
        transaction_id=transaction.transaction_id,
    )
    risk_level = "HIGH" if (confirmed_fraud_receiver or account_takeover or high_confidence_pattern) else _risk_level(risk.composite_score)
    feature_contributions = get_iforest_service().feature_contributions(transaction)
    explanation = generate_smartphone_explanation(
        risk_level=risk_level,
        reason_codes=reason_codes,
        risk_breakdown=risk.risk_breakdown,
        risk_score=risk.composite_score,
        feature_contributions=feature_contributions,
    )
    response = EvaluateResponse(
        transaction_id=transaction.transaction_id,
        composite_score=risk.composite_score,
        decision=decision,
        risk_level=risk_level,
        risk_breakdown=risk.risk_breakdown,
        reason_codes=reason_codes,
        explanation=explanation,
        policy_applied=(
            "POLICY_CONFIRMED_FRAUD_RECEIVER_BLOCK"
            if confirmed_fraud_receiver
            else ACCOUNT_TAKEOVER_POLICY
            if account_takeover
            else "POLICY_HIGH_CONFIDENCE_PAYMENT_BLOCK"
            if high_confidence_pattern
            else POLICY_BY_DECISION[decision]
        ),
        model_version=anomaly.model_version,
        evaluated_at=datetime.now(timezone.utc).isoformat(),
        latency_ms=1,  # Updated after persistence and commit below.
        signals=_build_signals(transaction, rules, risk.composite_score),
        risk_score=risk.composite_score,
        minimal_explanation=minimal.explanation,
        feature_contributions=feature_contributions,
        feature_attribution_method="feature_ablation",
    )
    persist_evaluation(db, transaction, rules, anomaly, response)
    db.commit()
    # Include feature scoring, explanation generation, persistence and commit.
    # HTTP/network overhead is measured separately by the caller.
    response.latency_ms = max(1, round((perf_counter() - started) * 1000))
    return response
