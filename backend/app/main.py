from contextlib import asynccontextmanager
import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.accounts import router as accounts_router
from app.api.blocked_receivers import router as blocked_receivers_router
from app.api.dashboard import router as dashboard_router
from app.api.lookups import router as lookups_router
from app.api.transactions import router as transactions_router
from app.api.auditor import router as auditor_router
from app.core.config import get_cors_origins
from app.reports import router as reports_router
from app.db.session import get_engine, init_db
from app.ml.iforest import get_iforest_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    get_iforest_service()
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(transactions_router)
app.include_router(auditor_router)
app.include_router(dashboard_router)
app.include_router(accounts_router)
app.include_router(blocked_receivers_router)
app.include_router(lookups_router)
app.include_router(reports_router)


@app.get("/")
def root():
    return {
        "service": "SentinelAI API",
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
        "evaluate": {
            "method": "POST",
            "path": "/transactions/evaluate",
        },
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/version")
def version():
    """Expose the deployed Git revision for release verification."""
    return {"commit": os.getenv("RENDER_GIT_COMMIT", "local")}



@app.get("/ready")
def readiness():
    """Check database and model dependencies without exposing internal errors."""
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
        model = get_iforest_service()
        if model.model_status != "success":
            raise RuntimeError("Anomaly model is not ready")
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Service dependencies are not ready",
        ) from exc

    return {
        "status": "ready",
        "database": "ok",
        "model": model.model_status,
    }
