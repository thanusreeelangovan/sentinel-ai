"""Contract tests for the Isolation Forest service.

These tests validate output shape and deterministic behaviour. They do not claim
fraud-detection accuracy against real or independently labelled payment traffic.
"""

from __future__ import annotations

import math

import pytest

from app.ml.baseline import load_training_transactions
from app.ml.features import FEATURE_NAMES
from app.ml.iforest import IsolationForestService
from app.schemas.transaction import Transaction


@pytest.fixture(scope="module")
def detector() -> IsolationForestService:
    return IsolationForestService()


@pytest.fixture(scope="module")
def sample_transaction() -> Transaction:
    return Transaction.model_validate(load_training_transactions()[0])


def test_anomaly_score_is_bounded_and_identifies_model(detector, sample_transaction) -> None:
    result = detector.score(sample_transaction)

    assert 0.0 <= result.anomaly_score <= 100.0
    assert result.model_version == "iforest_v1"
    assert result.model_status == "success"


def test_anomaly_score_is_reproducible(detector, sample_transaction) -> None:
    first = detector.score(sample_transaction)
    second = detector.score(sample_transaction)

    assert first.anomaly_score == second.anomaly_score


def test_feature_ablation_contributions_are_finite_and_ranked(
    detector, sample_transaction
) -> None:
    contributions = detector.feature_contributions(sample_transaction)

    assert 0 < len(contributions) <= 8
    assert all(item["feature"] in FEATURE_NAMES for item in contributions)
    assert all(math.isfinite(float(item["contribution"])) for item in contributions)

    magnitudes = [abs(float(item["contribution"])) for item in contributions]
    assert magnitudes == sorted(magnitudes, reverse=True)


def test_synthetic_benchmark_returns_bounded_metrics_and_consistent_counts() -> None:
    from app.ml.benchmark import run_synthetic_benchmark

    result = run_synthetic_benchmark(sample_count_per_class=5)

    assert result["dataset_type"] == "synthetic_controlled_scenarios"
    assert result["sample_count"] == 10
    assert result["positive_cases"] == 5
    assert result["negative_cases"] == 5

    for metric in result["metrics"].values():
        assert 0.0 <= metric <= 1.0

    matrix = result["confusion_matrix"]
    assert sum(matrix.values()) == result["sample_count"]
    assert result["limitations"]
