"""Regression checks for the deterministic synthetic ML benchmark."""

from __future__ import annotations

from app.ml.benchmark import run_synthetic_benchmark


def test_synthetic_benchmark_is_balanced_and_reports_bounded_metrics() -> None:
    report = run_synthetic_benchmark(sample_count_per_class=5)

    assert report["dataset_type"] == "synthetic_controlled_scenarios"
    assert report["sample_count"] == 10
    assert report["positive_cases"] == 5
    assert report["negative_cases"] == 5
    assert report["decision_threshold"] == 70.0

    for metric in report["metrics"].values():
        assert 0.0 <= metric <= 1.0

    matrix = report["confusion_matrix"]
    assert sum(matrix.values()) == report["sample_count"]
    assert len(report["limitations"]) >= 3
