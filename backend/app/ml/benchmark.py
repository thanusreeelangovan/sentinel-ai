"""Deterministic synthetic comparison of rules-only and rules-plus-Isolation-Forest.

Labels describe authored scenarios, not confirmed fraud. Metrics are regression
measurements on synthetic data and must never be presented as production accuracy.
"""
from __future__ import annotations

import random
from statistics import mean
from time import perf_counter
from typing import Any

from sklearn.metrics import confusion_matrix, f1_score, precision_score, recall_score

from app.ml.iforest import IsolationForestService
from app.risk.decision import decide
from app.risk.engine import RiskSignals, calculate_risk
from app.rules.engine import evaluate_rules
from app.rules.state import reset_rule_state
from app.schemas.transaction import Transaction

BENCHMARK_VERSION = "synthetic_scenarios_v2"
BLOCK_THRESHOLD = 70.0


def _scenario(index: int, kind: str, rng: random.Random) -> tuple[Transaction, int, str, int]:
    """Return a labelled scenario. 1 means fraud-pattern; 0 means legitimate."""
    legitimate_large = kind == "legitimate_large_first_payment"
    fraud = kind in {"night_new_receiver_device", "emulator_new_receiver", "velocity_burst"}
    amount = (
        rng.uniform(55_000, 95_000) if legitimate_large
        else rng.uniform(25_000, 90_000) if fraud
        else rng.uniform(250, 4_000)
    )
    hour = 14 if legitimate_large or not fraud else rng.choice([0, 1, 2, 3, 4])
    receiver_type = "new_receiver" if kind in {"legitimate_large_first_payment", "night_new_receiver_device", "emulator_new_receiver"} else "merchant"
    device_type = "android_emulator" if kind == "emulator_new_receiver" else "android"
    previous_count = 35 if legitimate_large else 2 if fraud else 80
    device_id = f"DEV_{index:04d}" if device_type == "android" else f"EMU_{index:04d}"
    payload: dict[str, Any] = {
        "transaction_id": f"SYNTH_{kind}_{index:04d}",
        "user_id": f"SYNTH_USER_{kind}_{index:04d}",
        "amount": round(amount, 2),
        "currency": "INR",
        "receiver_id": f"REC_{kind}_{index:04d}",
        "receiver_type": receiver_type,
        "timestamp": f"2026-12-01T{hour:02d}:15:00+05:30",
        "device_id": device_id,
        "device_type": device_type,
        "location": {"latitude": 12.9716, "longitude": 77.5946},
        "user_context": {
            "account_age_days": 240 if not fraud else 12,
            "previous_transaction_count": previous_count,
            "usual_transaction_range": {"min": 100.0, "max": 5_000.0},
        },
    }
    label = 1 if fraud else 0
    recent_5m_count = 5 if kind == "velocity_burst" else 0\n    return Transaction.model_validate(payload), label, kind, recent_5m_count


def _metrics(labels: list[int], predictions: list[int], durations_ms: list[float]) -> dict[str, Any]:
    tn, fp, fn, tp = (int(value) for value in confusion_matrix(labels, predictions, labels=[0, 1]).ravel())
    ordered = sorted(durations_ms)
    p95 = ordered[min(len(ordered) - 1, int(0.95 * len(ordered)))]
    return {
        "precision": round(float(precision_score(labels, predictions, zero_division=0)), 4),
        "recall": round(float(recall_score(labels, predictions, zero_division=0)), 4),
        "f1": round(float(f1_score(labels, predictions, zero_division=0)), 4),
        "false_positive_rate": round(fp / max(fp + tn, 1), 4),
        "false_positives": fp,
        "true_negatives": tn,
        "false_negatives": fn,
        "true_positives": tp,
        "latency_ms": {
            "mean": round(mean(durations_ms), 3),
            "p95": round(p95, 3),
            "scope": "in_process_scoring_only; excludes HTTP, database and network",
        },
    }


def run_synthetic_benchmark(repeats_per_scenario: int = 20) -> dict[str, Any]:
    """Compare rules-only and combined scoring on balanced authored scenarios."""
    if repeats_per_scenario < 2:
        raise ValueError("repeats_per_scenario must be at least 2")

    rng = random.Random(20261229)
    model = IsolationForestService()  # cold-start training is intentionally excluded
    scenarios = (
        "routine_legitimate",
        "legitimate_large_first_payment",
        "night_new_receiver_device",
        "emulator_new_receiver",
        "velocity_burst",
    )
    rows = [
        _scenario(index, kind, rng)
        for index in range(repeats_per_scenario)
        for kind in scenarios
    ]
    labels: list[int] = []
    rules_predictions: list[int] = []
    combined_predictions: list[int] = []
    rules_times: list[float] = []
    combined_times: list[float] = []
    scenario_counts: dict[str, int] = {}

    for transaction, label, kind, recent_5m_count in rows:
        reset_rule_state()
        started = perf_counter()
        rules = evaluate_rules(transaction, recent_5m_count=recent_5m_count)
        rules_risk = calculate_risk(RiskSignals(
            anomaly=0.0,
            velocity=rules.velocity_score,
            receiver=rules.receiver_score,
            behavioral=rules.behavioral_score,
        ))
        rules_decision = decide(rules_risk.composite_score)
        rules_elapsed = (perf_counter() - started) * 1000

        started = perf_counter()
        anomaly = model.score(transaction)
        combined_risk = calculate_risk(RiskSignals(
            anomaly=anomaly.anomaly_score,
            velocity=rules.velocity_score,
            receiver=rules.receiver_score,
            behavioral=rules.behavioral_score,
        ))
        combined_decision = decide(combined_risk.composite_score)
        combined_elapsed = (perf_counter() - started) * 1000

        labels.append(label)
        rules_predictions.append(1 if rules_decision in {"VERIFY", "BLOCK"} else 0)
        combined_predictions.append(1 if combined_decision in {"VERIFY", "BLOCK"} else 0)
        rules_times.append(rules_elapsed)
        combined_times.append(combined_elapsed)
        scenario_counts[kind] = scenario_counts.get(kind, 0) + 1

    return {
        "benchmark": BENCHMARK_VERSION,
        "dataset_type": "synthetic_labelled_scenarios",
        "label_definition": "Authored fraud-pattern scenarios are positive; authored legitimate scenarios, including large first-time payments, are negative.",
        "sample_count": len(labels),
        "positive_cases": sum(labels),
        "negative_cases": len(labels) - sum(labels),
        "scenario_counts": scenario_counts,
        "positive_prediction_definition": "Any non-APPROVE decision (VERIFY or BLOCK) counts as a detection alert.",
        "models": {
            "rules_only": _metrics(labels, rules_predictions, rules_times),
            "rules_plus_isolation_forest": _metrics(labels, combined_predictions, combined_times),
        },
        "limitations": [
            "Synthetic scenario labels are not confirmed fraud outcomes.",
            "The benchmark is deterministic and intentionally small.",
            "Scoring latency excludes HTTP, database, cold-start training and network time.",
            "A BLOCK-only metric is strict; VERIFY cases are not counted as true positives.",
            "This benchmark does not estimate performance on real UPI traffic.",
        ],
    }
