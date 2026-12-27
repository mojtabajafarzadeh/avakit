"""FastAPI app factory for the avakit app (thin shell around avakit-core).

The core host API (engines/jobs/artifacts/models/uploads/settings/pipelines, `/ws`, `/ws/mic`,
security middleware and error handlers) comes from the `avakit` package of avakit-core. The app
adds:
- the license notices router (`/api/notices`, `/api/notices/file`);
- serving the built React UI (`apps/web/dist`, overridable with `AVAKIT_WEB_DIR`) with SPA
  fallback routes.
"""
from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI

from avakit.config import Settings
from avakit.main import create_app as create_core_app

from . import notices

REPO_ROOT = Path(__file__).resolve().parents[3]


def default_static_dir() -> Path:
    return Path(
        os.environ.get("AVAKIT_WEB_DIR") or (REPO_ROOT / "apps" / "web" / "dist")
    ).resolve()


def create_app(
    settings: Settings | None = None,
    token: str | None = None,
    token_provided: bool = False,
    static_dir: str | os.PathLike[str] | None = None,
) -> FastAPI:
    return create_core_app(
        settings=settings,
        token=token,
        token_provided=token_provided,
        extra_routers=(notices.router,),
        static_dir=static_dir if static_dir is not None else default_static_dir(),
    )
