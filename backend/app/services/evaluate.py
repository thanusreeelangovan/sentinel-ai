from datetime import datetime, timedelta, timezone
from time import perf_counter
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.ml.iforest import get_iforest_service, score_anomaly
from app.models.transaction import TransactionRecord
from app.risk.decision import decide
from app.risk.engine import RiskSignals, calculate_risk
from app.risk.thresholds import APPROVE_MAX_SCORE, VERIFY_MAX_SCORE
from app.explanation_reason.services import generate_minimal_explanation, generate_smartphone_explanation
from app.rules.engine import evaluate_rules
from app.schemas.evaluate import EvaluateResponse, EvaluationSignals
from app.schemas.rules import RuleEngineResult
from app.schemas.transaction import Transaction
from app.services.persistence import persist_evaluation

HIGH_ANOMALY_THRESHOLD = 70.0
POLICY_BY_DECISION = {"APPROVE":"POLICY_STANDARD_ALLOW_LIST_PASSED","VERIFY":"POLICY_STEP_UP_VERIFICATION_REQUIRED","BLOCK":"POLICY_ZERO_TRUST_DEVICE_COMPROMISE"}
ACCOUNT_TAKEOVER_POLICY = "POLICY_ACCOUNT_TAKEOVER_HARD_BLOCK"


def _recent_activity_counts(db: Session, transaction: Transaction) -> tuple[int, int]:
    """Count earlier persisted transactions for this user in true rolling windows."""
    five_minutes_ago = transaction.timestamp - timedelta(minutes=5)
    thirty_minutes_ago = transaction.timestamp - timedelta(minutes=30)
    base = select(func.count()).select_from(TransactionRecord).where(
        TransactionRecord.user_id == transaction.user_id,
        TransactionRecord.timestamp < transaction.timestamp,
    )
    count_5m = db.scalar(base.where(TransactionRecord.timestamp >= five_minutes_ago)) or 0
    count_30m = db.scalar(base.where(TransactionRecord.timestamp >= thirty_minutes_ago)) or 0
    return int(count_5m), int(count_30m)


def _is_account_takeover_pattern(transaction: Transaction, reason_codes: list[str]) -> bool:
    usual_max = max(float(transaction.user_context.usual_transaction_range.max),1.0)
    return transaction.timestamp.hour in range(0,5) and float(transaction.amount)/usual_max >= 5.0 and "NEW_RECEIVER" in reason_codes


def _risk_level(score: float) -> str:
    return "LOW" if score <= APPROVE_MAX_SCORE else "MEDIUM" if score <= VERIFY_MAX_SCORE else "HIGH"


def _build_signals(transaction: Transaction, rules: RuleEngineResult, score: float) -> EvaluationSignals:
    high = score > VERIFY_MAX_SCORE
    medium = APPROVE_MAX_SCORE < score <= VERIFY_MAX_SCORE
    emulator = transaction.device_type.strip().lower() in {"android_emulator","new_device"} or "emu" in transaction.device_id.lower()
    cadence = f"DEVIANT_CADENCE (Score: {round(rules.behavioral_score)}/100)" if high else "MODERATE_VARIANCE" if medium else "NATURAL_HUMAN_CADENCE"
    geo = "HIGH_VELOCITY_IP_HOP" if high else "LOCAL_RADIUS_MATCH"
    device = "EMULATOR_ENVIRONMENT" if emulator else "PRIMARY_TRUSTED_DEVICE"
    return EvaluationSignals(behavioral_cadence=cadence,geo_hop_velocity=geo,device_trust=device,typing_entropy=12 if high else 58 if medium else 88,gyro_tilt=0.0 if emulator or high else 24.5 if medium else 41.5,is_clipboard_paste=emulator or high,hardware_trust_score=18 if emulator else 64 if medium else 96,human_probability=8 if high else 72 if medium else 99)


def evaluate_transaction(transaction: Transaction, db: Session) -> EvaluateResponse:
    started = perf_counter()
    recent_5m, recent_30m = _recent_activity_counts(db, transaction)
    rules = evaluate_rules(transaction,recent_5m,recent_30m)
    anomaly = score_anomaly(transaction)
    risk = calculate_risk(RiskSignals(anomaly=anomaly.anomaly_score,velocity=rules.velocity_score,receiver=rules.receiver_score,behavioral=rules.behavioral_score))
    reason_codes = list(rules.rules_triggered)
    if anomaly.anomaly_score >= HIGH_ANOMALY_THRESHOLD: reason_codes.insert(0,"HIGH_ANOMALY")
    account_takeover = _is_account_takeover_pattern(transaction,reason_codes)
    decision = "BLOCK" if account_takeover else decide(risk.composite_score)
    reason_texts = list(rules.reason_codes)
    if account_takeover:
        reason_codes.insert(0,"ACCOUNT_TAKEOVER_SUSPECTED")
        reason_texts.insert(0,"Account takeover pattern: unusual hour, extreme amount, and new receiver")
    minimal = generate_minimal_explanation(decision=decision,reason_codes=reason_codes,reason_texts=reason_texts,risk_breakdown=risk.risk_breakdown,risk_score=risk.composite_score,transaction_id=transaction.transaction_id)
    level = "HIGH" if account_takeover else _risk_level(risk.composite_score)
    explanation = generate_smartphone_explanation(risk_level=level,reason_codes=reason_codes,risk_breakdown=risk.risk_breakdown,risk_score=risk.composite_score,shap_features=get_iforest_service().feature_contributions(transaction))
    response = EvaluateResponse(transaction_id=transaction.transaction_id,composite_score=risk.composite_score,decision=decision,risk_level=level,risk_breakdown=risk.risk_breakdown,reason_codes=reason_codes,explanation=explanation,policy_applied=ACCOUNT_TAKEOVER_POLICY if account_takeover else POLICY_BY_DECISION[decision],model_version=anomaly.model_version,evaluated_at=datetime.now(timezone.utc).isoformat(),latency_ms=max(1,round((perf_counter()-started)*1000)),signals=_build_signals(transaction,rules,risk.composite_score),risk_score=risk.composite_score,minimal_explanation=minimal.explanation)
    persist_evaluation(db,transaction,rules,anomaly,response)
    db.commit()
    return response
