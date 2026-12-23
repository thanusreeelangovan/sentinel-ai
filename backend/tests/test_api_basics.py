"""Regression tests for the public FastAPI entry points and request validation."""

from __future__ import annotations


def test_root_returns_service_discovery_information(client) -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert response.json() == {
        "service": "SentinelAI API",
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
        "evaluate": {
            "method": "POST",
            "path": "/transactions/evaluate",
        },
    }


def test_health_and_openapi_documentation_are_available(client) -> None:
    health = client.get("/health")
    docs = client.get("/docs")
    openapi = client.get("/openapi.json")

    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert docs.status_code == 200
    assert "text/html" in docs.headers["content-type"]
    assert openapi.status_code == 200
    assert "/transactions/evaluate" in openapi.json()["paths"]


def test_evaluate_rejects_an_empty_transaction_payload(client) -> None:
    response = client.post("/transactions/evaluate", json={})

    assert response.status_code == 422
    assert response.json()["detail"]



def test_version_reports_local_revision_by_default(client, monkeypatch) -> None:
    monkeypatch.delenv("RENDER_GIT_COMMIT", raising=False)

    response = client.get("/version")

    assert response.status_code == 200
    assert response.json() == {"commit": "local"}


def test_version_reports_render_revision(client, monkeypatch) -> None:
    monkeypatch.setenv("RENDER_GIT_COMMIT", "test-commit-sha")

    response = client.get("/version")

    assert response.status_code == 200
    assert response.json() == {"commit": "test-commit-sha"}


def test_readiness_checks_database_and_model_dependencies(client) -> None:
    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "database": "ok",
        "model": "success",
    }
