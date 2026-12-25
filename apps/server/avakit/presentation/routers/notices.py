"""License notices endpoint (PLAN §8: all component notices visible inside the app, including
PDFium/pypdfium2 licenses).

Sources:
- `LICENSE_NOTICES.md` in the repository root (table of components and licenses);
- `LICENSE` (main license, first lines as the title);
- the `licenses/` directory shipped inside the installed `pypdfium2` package
  (`pypdfium2-<version>.dist-info/licenses/LICENSES/` and `BUILD_LICENSES/`), which contains
  PDFium's own license and the licenses of the libraries bundled into pdfium-binaries.

Nothing is copied into git: the pypdfium2 license files are read from the installed package
at runtime, and if pypdfium2 is not installed a note says so.
"""
from __future__ import annotations

import importlib.metadata
import os
import re
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Query, Request

from ...domain.errors import DomainError, ErrorCode

router = APIRouter(prefix="/api", tags=["notices"])

_REPO_ROOT = Path(__file__).resolve().parents[5]
MAX_NOTICE_CHARS = 200_000


def _notices_dir() -> Path:
    override = os.environ.get("AVAKIT_NOTICES_DIR")
    if override:
        return Path(override)
    return _REPO_ROOT


def parse_notices_table(markdown: str) -> list[dict[str, str]]:
    """Parse the first markdown table in LICENSE_NOTICES.md into a list of dicts."""
    rows: list[dict[str, str]] = []
    header: list[str] | None = None
    for raw in markdown.splitlines():
        line = raw.strip()
        if not line.startswith("|"):
            if header is not None and rows:
                break
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if header is None:
            header = cells
            continue
        if all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
            continue
        if len(cells) != len(header):
            continue
        rows.append(dict(zip(header, cells)))
    return rows


def _pypdfium2_licenses() -> dict[str, Any]:
    try:
        dist = importlib.metadata.distribution("pypdfium2")
    except importlib.metadata.PackageNotFoundError:
        return {
            "installed": False,
            "version": None,
            "note": "pypdfium2 is not installed in this Python environment",
            "files": [],
        }
    base = Path(dist._path) / "licenses"
    files: list[dict[str, Any]] = []
    if base.is_dir():
        for p in sorted(base.rglob("*")):
            if p.is_file():
                rel = p.relative_to(base).as_posix()
                files.append({"name": rel, "size": p.stat().st_size})
    return {
        "installed": True,
        "version": dist.version,
        "license": dist.metadata.get("License"),
        "home_page": dist.metadata.get("Home-page"),
        "files": files,
    }


def _find_notice_file(rel: str) -> Path | None:
    base = _notices_dir().resolve()
    candidate = (base / rel).resolve()
    if base not in candidate.parents or not candidate.is_file():
        return None
    return candidate


@router.get("/notices")
async def get_notices(request: Request):
    root = _notices_dir()
    md_path = _find_notice_file("LICENSE_NOTICES.md")
    markdown = md_path.read_text(encoding="utf-8", errors="replace") if md_path else ""
    lic_path = _find_notice_file("LICENSE")
    main_license = ""
    if lic_path is not None:
        main_license = lic_path.read_text(encoding="utf-8", errors="replace")[:2000]
    return {
        "notices_dir": str(root),
        "has_notices_file": md_path is not None,
        "has_license_file": lic_path is not None,
        "markdown": markdown[:MAX_NOTICE_CHARS],
        "main_license_preview": main_license,
        "components": parse_notices_table(markdown),
        "pypdfium2": _pypdfium2_licenses(),
    }


@router.get("/notices/file")
async def get_notice_file(request: Request, path: str = Query(..., min_length=1)):
    """Read one PDFium/pypdfium2 license file by its path under pypdfium2's `licenses/` dir."""
    try:
        dist = importlib.metadata.distribution("pypdfium2")
    except importlib.metadata.PackageNotFoundError as e:
        raise DomainError(ErrorCode.NOT_FOUND, "pypdfium2 is not installed") from e
    base = (Path(dist._path) / "licenses").resolve()
    target = (base / path).resolve()
    if base not in target.parents or not target.is_file():
        raise DomainError(ErrorCode.NOT_FOUND, f"notice file `{path}` not found")
    text = target.read_text(encoding="utf-8", errors="replace")
    return {"name": path, "text": text[:MAX_NOTICE_CHARS], "size": target.stat().st_size}
