"""Engine listing and status endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Request

from ..state import AppState

router = APIRouter(prefix="/api", tags=["engines"])


@router.get("/engines")
async def list_engines(request: Request):
    state: AppState = request.app.state.avakit
    engines = state.engines.list()
    return {
        "engines": [d.to_dict() for d in engines],
        "errors": state.engines.errors(),
    }


@router.get("/engines/{engine_id}")
async def get_engine(engine_id: str, request: Request):
    state: AppState = request.app.state.avakit
    d = state.engines.get(engine_id)
    ep = state.supervisor._processes.get(engine_id)
    running = ep is not None and ep.proc.returncode is None and not ep.closed
    return {**d.to_dict(), "running": running, "loaded_model": ep.model_id if running else None}


@router.post("/engines/scan")
async def scan_engines(request: Request):
    state: AppState = request.app.state.avakit
    engines = state.engines.scan()
    return {
        "engines": [d.to_dict() for d in sorted(engines.values(), key=lambda x: x.id)],
        "errors": state.engines.errors(),
    }
