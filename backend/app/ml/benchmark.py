"""Deterministic synthetic benchmark for the Isolation Forest anomaly scorer.

The generated labels represent controlled test patterns, not confirmed fraud.
Metrics from this benchmark must never be presented as production fraud accuracy.
"""

from __future__ import annotations

import random
from datetime import datetime, timezone
from typing import Any

from sklearn.metrics import confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score

from app.ml.iforest import IsolationForestService
from app.schemas.transaction import Transaction

BENCHMARK_VERSION = "synthetic_scenarios_v1"
RISK_THRESHOLD = 70.0


def _make_transaction(index: int, anomalous: bool, rng: random.Random) -> Transaction:
    if anomalous:
        amount = rng.uniform(25_000.0, 90_000.0)
        hour = rng.choice([0, 1, 2, 3, 4])
        account_age_days = rng.randint(1, 30)
        previous_count = rng.randint(0, 5)
        device_type = "web"
        receiver_type = "user"
        location = None
    else:
        amount = rng.uniform(250.0, 3_500.0)
        hour = rng.randint(9, 18)
        account_age_days = rng.randint(90, 500)
        previous_count = rng.randint(20, 200)
        device_type = rng.choice(["android", "ios"])
        receiver_type = rng.choice(["merchant", "user"])
        location = {
            "latitude": 12.95 + rng.uniform(-0.03, 0.03),
            "longitude": 77.58 + rng.uniform(-0.03, 0.03),
        }

    payload: dict[str, Any] = {
        "transaction_id": f"BENCH_{'ANOM' if anomalous else 'NORM'}_{index:04d}",
        "user_id": f"BENCH_USER_{index:04d}",
        "amount": round(amount, 2),
        "currency": "INR",
        "receiver_id": f"BENCH_RECEIVER_{index:04d}",
        "receiver_type": receiver_type,
        "timestamp": datetime(
            2026, 4, 1, hour, rng.randint(0, 59), tzinfo=timezone.utc
        ).isoformat(),
        "device_id": f"BENCH_DEVICE_{index:04d}",
        "device_type": device_type,
        "location": location,
        "user_context": {
            "account_age_days": account_age_days,
            "previous_transaction_count": previous_count,
            "usual_transaction_range": {"min": 100.0, "max": 5_000.0},
        },
    }
    return Transaction.model_validate(payload)


def run_synthetic_benchmark(sample_count_per_class: int = 50) -> dict[str, Any]:
    """Evaluate the fitted model against balanced, deterministic synthetic cases."""

    if sample_count_per_class < 2:
        raise ValueError("sample_count_per_class must be at least 2")

    rng = random.Random(20261223)
    model = IsolationForestService()
    labels: list[int] = []
    scores: list[float] = []

    for index in range(sample_count_per_class):
        for anomalous, label in ((False, 0), (True, 1)):
            transaction = _make_transaction(index, anomalous, rng)
            score = float(model.score(transaction).anomaly_score)
            labels.append(label)
            scores.append(score)

    predictions = [1 if score >= RISK_THRESHOLD else 0 for score in scores]
    tn, fp, fn, tp = (int(value) for value in confusion_matrix(labels, predictions, labels=[0, 1]).ravel())

    return {
        "benchmark": BENCHMARK_VERSION,
        "model_version": model.model_version,
        "dataset_type": "synthetic_controlled_scenarios",
        "sample_count": len(labels),
        "positive_cases": sum(labels),
        "negative_cases": len(labels) - sum(labels),
        "decision_threshold": RISK_THRESHOLD,
        "metrics": {
            "precision": round(float(precision_score(labels, predictions, zero_division=0)), 4),
            "recall": round(float(recall_score(labels, predictions, zero_division=0)), 4),
            "f1": round(float(f1_score(labels, predictions, zero_division=0)), 4),
            "roc_auc": round(float(roc_auc_score(labels, scores)), 4),
        },
        "confusion_matrix": {
            "true_negative": tn,
            "false_positive": fp,
            "false_negative": fn,
            "true_positive": tp,
        },
        "limitations": [
            "Labels are generated from predefined synthetic patterns.",
            "This benchmark does not estimate performance on real UPI traffic.",
            "Results are useful for regression checks, not production fraud claims.",
        ],
    }
