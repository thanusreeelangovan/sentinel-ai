import os

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.webhook_security import verify_webhook_signature
from app.models.risk_assessment import RiskAssessment
from app.models.audit_log import AuditLog
from app.schemas.webhook import IncomingTransactionDecision

from app.db.session import get_db
from app.explanation_reason.schemas import DetailedExplanation
from app.schemas.evaluate import EvaluateResponse
from app.schemas.reads import TransactionRead
from app.schemas.report import TransactionReportResponse
from app.schemas.transaction import Transaction
from app.services.evaluate import evaluate_transaction
from app.services.queries import get_risk_details, get_transaction, list_transactions
from app.services.report import report_transaction

router = APIRouter()


@router.post(
    "/webhooks/transactions/incoming",
    response_model=IncomingTransactionDecision,
)
async def receive_incoming_transaction_event(
    request: Request,
    x_sentinel_signature: str | None = Header(default=None),
    x_sentinel_timestamp: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> IncomingTransactionDecision:
    """
    Receive a signed pre-settlement event from an authorised payment provider.
    The response is a risk decision for the provider to enforce; this API cannot
    itself reverse, hold, or reject a real UPI transfer.
    """
    raw_body = await request.body()
    if not os.getenv("SENTINELAI_WEBHOOK_SECRET"):
        raise HTTPException(
            status_code=503,
            detail="Incoming transaction webhook is not configured",
        )
    if not verify_webhook_signature(raw_body, x_sentinel_signature, x_sentinel_timestamp):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        transaction = Transaction.model_validate_json(raw_body)
    except Exception as exc:
        raise HTTPException(status_code=422, detail="Invalid transaction event payload") from exc

    existing = db.scalar(
        select(RiskAssessment).where(
            RiskAssessment.transaction_id == transaction.transaction_id
        )
    )
    if existing is not None:
        return IncomingTransactionDecision(
            transaction_id=transaction.transaction_id,
            decision=existing.decision,
            risk_score=float(existing.composite_score),
            model_version=existing.model_version,
            action=_provider_action(existing.decision),
            duplicate=True,
            provider_enforcement_required=True,
        )

    try:
        evaluation = evaluate_transaction(transaction, db)
    except IntegrityError:
        # Two identical signed events can arrive concurrently and both pass the
        # initial lookup. The unique transaction ID is the final idempotency guard.
        db.rollback()
        existing = db.scalar(
            select(RiskAssessment).where(
                RiskAssessment.transaction_id == transaction.transaction_id
            )
        )
        if existing is None:
            raise
        return IncomingTransactionDecision(
            transaction_id=transaction.transaction_id,
            decision=existing.decision,
            risk_score=float(existing.composite_score),
            model_version=existing.model_version,
            action=_provider_action(existing.decision),
            duplicate=True,
            provider_enforcement_required=True,
        )

    return IncomingTransactionDecision(
        transaction_id=evaluation.transaction_id,
        decision=evaluation.decision,
        risk_score=evaluation.composite_score,
        model_version=evaluation.model_version,
        action=_provider_action(evaluation.decision),
        duplicate=False,
        provider_enforcement_required=True,
    )


def _provider_action(decision: str) -> str:
    if decision == "BLOCK":
        return "REJECT_OR_HOLD_BEFORE_CREDIT"
    if decision == "VERIFY":
        return "HOLD_FOR_REVIEW"
    return "ALLOW_CREDIT"


@router.post("/evaluate", response_model=EvaluateResponse)
@router.post("/transactions/evaluate", response_model=EvaluateResponse)
def post_evaluate_transaction(
    transaction: Transaction,
    db: Session = Depends(get_db),
) -> EvaluateResponse:
    return evaluate_transaction(transaction, db)


@router.get("/transactions", response_model=list[TransactionRead])
def get_transactions(db: Session = Depends(get_db)) -> list[TransactionRead]:
    return list_transactions(db)


@router.post(
    "/transactions/{transaction_id}/report",
    response_model=TransactionReportResponse,
)
def post_transaction_report(
    transaction_id: str,
    payload: dict | None = Body(default=None),
    db: Session = Depends(get_db),
) -> TransactionReportResponse:
    reason = str((payload or {}).get("reason", "User suspects this payment may be fraudulent."))[:500]
    result = report_transaction(db, transaction_id, reason)
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Transaction not found",
        )
    return result


@router.get("/transactions/{transaction_id}/report")
def get_transaction_report_status(
    transaction_id: str,
    db: Session = Depends(get_db),
):
    """Return the review state for a transaction report in the demo account."""
    record = get_transaction(db, transaction_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    report = db.scalar(
        select(AuditLog)
        .where(AuditLog.transaction_id == transaction_id, AuditLog.event_type == "REPORT")
        .order_by(AuditLog.created_at.desc())
        .limit(1)
    )
    if report is None:
        raise HTTPException(status_code=404, detail="No fraud report exists for this transaction")
    details = report.details or {}
    return {
        "transaction_id": transaction_id,
        "review_status": details.get("review_status", "PENDING"),
        "reason": details.get("reason", ""),
        "review_notes": details.get("review_notes", ""),
        "reported_at": report.created_at.isoformat() if report.created_at else None,
        "reviewed_at": details.get("reviewed_at"),
    }


@router.get(
    "/transactions/{transaction_id}/risk-details",
    response_model=DetailedExplanation,
)
def get_transaction_risk_details(
    transaction_id: str,
    db: Session = Depends(get_db),
) -> DetailedExplanation:
    details = get_risk_details(db, transaction_id)
    if details is None:
        raise HTTPException(
            status_code=404,
            detail="Transaction not found",
        )
    return details


@router.get("/transactions/{transaction_id}", response_model=TransactionRead)
def get_transaction_by_id(
    transaction_id: str,
    db: Session = Depends(get_db),
) -> TransactionRead:
    transaction = get_transaction(db, transaction_id)
    if transaction is None:
        raise HTTPException(
            status_code=404,
            detail="Transaction not found",
        )
    return transaction
