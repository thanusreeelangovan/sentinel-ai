from typing import Literal

from pydantic import BaseModel, ConfigDict


class IncomingTransactionDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transaction_id: str
    decision: Literal["APPROVE", "VERIFY", "BLOCK"]
    risk_score: float
    model_version: str
    action: Literal["ALLOW_CREDIT", "HOLD_FOR_REVIEW", "REJECT_OR_HOLD_BEFORE_CREDIT"]
    duplicate: bool = False
    provider_enforcement_required: bool = True
