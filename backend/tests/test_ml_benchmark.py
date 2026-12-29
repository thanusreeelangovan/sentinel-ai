"""Regression checks for the deterministic synthetic comparison benchmark."""

from __future__ import annotations

from app.ml.benchmark import run_synthetic_benchmark


def test_synthetic_benchmark_compares_rules_and_model_with_legitimate_edge_case() -> None:
    report = run_synthetic_benchmark(repeats_per_scenario=2)

    assert report["dataset_type"] == "synthetic_labelled_scenarios"
    assert report["sample_count"] == 10
    assert report["positive_cases"] == 6
    assert report["negative_cases"] == 4
    assert report["scenario_counts"]["legitimate_large_first_payment"] == 2

    assert set(report["models"]) == {"rules_only", "rules_plus_isolation_forest"}
    for model_metrics in report["models"].values():
        for metric in ("precision", "recall", "f1", "false_positive_rate"):
            assert 0.0 <= model_metrics[metric] <= 1.0
        assert model_metrics["latency_ms"]["mean"] >= 0.0
        assert model_metrics["latency_ms"]["p95"] >= 0.0
