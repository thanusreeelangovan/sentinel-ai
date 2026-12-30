"""Auditor review queue for customer-submitted transaction reports.

The shared-key gate is a prototype access control. Production deployments must
replace it with verified identity-provider sessions and role-based authorization.
"""
import hmac
import os
from datetime import timezone

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.audit_log import AuditLog
from app.models.transaction import TransactionRecord

router = APIRouter(prefix="/auditor", tags=["Auditor review"])


class ReviewUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: str = Field(pattern="^(CONFIRMED_FRAUD|LEGITIMATE|ESCALATED)$")
    notes: str = Field(default="", max_length=1000)


def _require_auditor(x_sentinel_auditor_key: str | None = Header(default=None)):
    expected = os.getenv("SENTINEL_AUDITOR_KEY")
    if not expected:
        raise HTTPException(status_code=503, detail="Auditor access is not configured.")
    if not x_sentinel_auditor_key or not hmac.compare_digest(x_sentinel_auditor_key, expected):
        raise HTTPException(status_code=401, detail="Invalid auditor credentials.")
    return True


@router.get("/reports", dependencies=[Depends(_require_auditor)])
def list_reported_transactions(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.event_type == "REPORT")
        .order_by(AuditLog.created_at.desc())
    ).all()
    results = []
    for row in rows:
        transaction = db.scalar(select(TransactionRecord).where(TransactionRecord.transaction_id == row.transaction_id))
        details = row.details or {}
        results.append({
            "report_id": str(row.id),
            "transaction_id": row.transaction_id,
            "reported_at": row.created_at.isoformat() if row.created_at else None,
            "amount": float(transaction.amount) if transaction else None,
            "receiver_id": transaction.receiver_id if transaction else None,
            "sender_id": transaction.user_id if transaction else None,
            "risk_score": float(row.risk_score),
            "risk_decision": row.decision,
            "reason": details.get("reason", "User suspects this payment may be fraudulent."),
            "review_status": details.get("review_status", "PENDING"),
            "review_notes": details.get("review_notes", ""),
        })
    return results


@router.patch("/reports/{report_id}", dependencies=[Depends(_require_auditor)])
def review_report(report_id: str, payload: ReviewUpdate, db: Session = Depends(get_db)):
    try:
        import uuid
        report_uuid = uuid.UUID(report_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Report not found.") from exc
    row = db.scalar(select(AuditLog).where(AuditLog.id == report_uuid, AuditLog.event_type == "REPORT"))
    if row is None:
        raise HTTPException(status_code=404, detail="Report not found.")
    details = dict(row.details or {})
    details["review_status"] = payload.status
    details["review_notes"] = payload.notes
    details["reviewed_at"] = __import__("datetime").datetime.now(timezone.utc).isoformat()
    row.details = details
    db.add(row)
    db.commit()
    return {"report_id": report_id, "review_status": payload.status, "review_notes": payload.notes}
