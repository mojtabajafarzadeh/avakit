"""License notices endpoint for the avakit app (PLAN §8: all component notices visible inside
the app, including PDFium/pypdfium2 licenses).

Sources:
- `LICENSE_NOTICES.md` in this repository (app/UI components such as the Vazirmatn font);
- `LICENSE_NOTICES.md` in the avakit-core checkout (`core/` or `../avakit-core`: engines, crates and
  host deps); both files are combined and their component tables listed together;
- `LICENSE` (main license, first lines as the title);
- the `licenses/` directory shipped inside the installed `pypdfium2` package
  (`pypdfium2-<version>.dist-info/licenses/`), which contains PDFium's own license and the
  licenses of the libraries bundled into pdfium-binaries.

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

from avakit.domain.errors import DomainError, ErrorCode

router = APIRouter(prefix="/api", tags=["notices"])

REPO_ROOT = Path(__file__).resolve().parents[3]
MAX_NOTICE_CHARS = 200_000


def _notices_dirs() -> list[Path]:
    override = os.environ.get("AVAKIT_NOTICES_DIR")
    if override:
        return [Path(override)]
    dirs = [REPO_ROOT]
    for candidate in (REPO_ROOT / "core", REPO_ROOT.parent / "avakit-core"):
        if (candidate / "LICENSE_NOTICES.md").is_file():
            dirs.append(candidate)
            break
    return dirs


def _read_notices(base: Path) -> str:
    base = base.resolve()
    candidate = (base / "LICENSE_NOTICES.md").resolve()
    if base not in candidate.parents or not candidate.is_file():
        return ""
    return candidate.read_text(encoding="utf-8", errors="replace")


def parse_notices_table(markdown: str) -> list[dict[str, str]]:
    """Parse the markdown component tables of LICENSE_NOTICES.md into a list of dicts."""
    rows: list[dict[str, str]] = []
    header: list[str] | None = None
    for raw in markdown.splitlines():
        line = raw.strip()
        if not line.startswith("|"):
            if header is not None and rows:
                header = None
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


@router.get("/notices")
async def get_notices(request: Request):
    dirs = _notices_dirs()
    parts = [text for text in (_read_notices(d) for d in dirs) if text]
    markdown = "\n\n".join(parts)
    main_license = ""
    has_license = False
    for base in dirs:
        base = base.resolve()
        candidate = (base / "LICENSE").resolve()
        if base in candidate.parents and candidate.is_file():
            has_license = True
            main_license = candidate.read_text(encoding="utf-8", errors="replace")[:2000]
            break
    return {
        "notices_dir": ", ".join(str(d) for d in dirs),
        "has_notices_file": bool(parts),
        "has_license_file": has_license,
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
