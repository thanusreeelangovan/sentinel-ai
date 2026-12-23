"""Input schema boundaries for transaction amounts."""

from __future__ import annotations

from copy import deepcopy

import pytest
from pydantic import ValidationError

from app.ml.baseline import load_training_transactions
from app.schemas.transaction import Transaction


def test_transaction_schema_accepts_amount_within_prototype_cap() -> None:
    payload = deepcopy(load_training_transactions()[0])
    payload["amount"] = 99_999.99

    transaction = Transaction.model_validate(payload)

    assert float(transaction.amount) == 99_999.99


def test_transaction_schema_rejects_amount_above_prototype_cap() -> None:
    payload = deepcopy(load_training_transactions()[0])
    payload["amount"] = 100_000.01

    with pytest.raises(ValidationError):
        Transaction.model_validate(payload)


def test_transaction_schema_rejects_non_positive_amount() -> None:
    payload = deepcopy(load_training_transactions()[0])
    payload["amount"] = 0

    with pytest.raises(ValidationError):
        Transaction.model_validate(payload)
