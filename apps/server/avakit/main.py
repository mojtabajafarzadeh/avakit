"""FastAPI app factory for the avakit host."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .config import Settings
from .domain.errors import DomainError
from .domain.protocol import PROTOCOL_VERSION
from .presentation.errors import domain_error_handler
from .presentation.routers import engines, jobs
from .presentation.security import host_header_allowed, origin_allowed, token_valid
from .presentation.state import AppState
from .presentation.websocket import router as ws_router

log = logging.getLogger("avakit")

MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def create_app(
    settings: Settings | None = None,
    token: str | None = None,
    token_provided: bool = False,
) -> FastAPI:
    settings = settings or Settings.from_env()
    if not token_provided:
        from .presentation.security import new_token, token_from_env

        token = token_from_env() or (new_token() if settings.require_token else None)

    state = AppState(settings, token)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        state.engines.scan()
        try:
            yield
        finally:
            await state.supervisor.shutdown_all()

    app = FastAPI(title="avakit", version="0.1.0", lifespan=lifespan)
    app.state.avakit = state

    @app.middleware("http")
    async def local_security(request: Request, call_next):
        # Host header check (DNS rebinding protection)
        if not host_header_allowed(request.headers.get("host"), settings.port):
            return JSONResponse(
                status_code=403, content={"code": "forbidden", "message": "invalid Host header"}
            )
        # Origin check for browser requests
        if not origin_allowed(request.headers.get("origin"), settings.port):
            return JSONResponse(
                status_code=403, content={"code": "forbidden", "message": "invalid Origin"}
            )
        # Token required for mutating requests and for all /api access when a token is set
        if request.method in MUTATING_METHODS and not token_valid(
            state.token, request.headers.get("x-avakit-token")
        ):
            return JSONResponse(
                status_code=403,
                content={"code": "forbidden", "message": "missing or invalid X-Avakit-Token"},
            )
        return await call_next(request)

    app.add_exception_handler(DomainError, domain_error_handler)
    app.include_router(engines.router)
    app.include_router(jobs.router)
    app.include_router(ws_router)

    @app.get("/api/health")
    async def health():
        return {
            "status": "ok",
            "protocol": PROTOCOL_VERSION,
            "engines": [d.id for d in state.engines.list()],
        }

    return app
