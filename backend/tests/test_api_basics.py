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
