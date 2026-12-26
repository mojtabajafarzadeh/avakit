"""ModelManager: model file status, resumable download, SHA-256 verification, local import.

Storage layout (docs/architecture.md §۱۱):
- Models live under `<data_dir>/models/<engine-id>/<model-id>/` with the file `name` from the
  manifest (which may contain sub-paths like `voices/voices.json` or `assets/en_gb.json.gz`).
- A manifest file may be `.gz`: the downloaded/imported bytes are the gzip stream and `sha256`/
  `size` describe that compressed file. It is kept on disk as-is (engines such as pokka expect
  `assets/*.gz`); if the manifest also has `uncompressed_sha256`/`uncompressed_size`, the
  decompressed content is verified too.
- Downloads only start on explicit API calls (user click). They use HTTP Range to resume an
  existing `.part` file, verify size + SHA-256, and atomically move the file into place.
- Local import copies a user-chosen file (or `.gz`) from disk, verifies it like a download, and
  stores it under the target model directory.

All paths are built from validated manifest names (`is_safe_relative_name`) plus validated
engine/model ids; nothing from a request is joined into a path directly.
"""
from __future__ import annotations

import asyncio
import gzip
import hashlib
import logging
import os
import re
import shutil
import time
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from ..domain.engine import (
    EngineDescriptor,
    EngineManifest,
    ModelFile,
    ModelSpec,
    is_safe_relative_name,
)
from ..domain.errors import DomainError, ErrorCode

log = logging.getLogger("avakit.models")

ENGINE_ID_RE = re.compile(r"^[a-z0-9-]+$")
SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
GZIP_MAGIC = b"\x1f\x8b"
TZF_MAGICS = (b"TZF1", b"TZF2", b"TZF3", b"TZF4", b"TZF5")
CHUNK_SIZE = 256 * 1024
USER_AGENT = "avakit-model-manager/0.1"
# Model pack (zip) limits: protects against zip bombs and huge packs.
MAX_PACK_FILES = 4096
MAX_PACK_UNCOMPRESSED_BYTES = 16 * 1024 * 1024 * 1024  # 16 GiB
MAX_PACK_FILE_BYTES = 8 * 1024 * 1024 * 1024  # 8 GiB per file


@dataclass
class FileStatus:
    name: str
    present: bool
    verified: bool
    path: str
    size: int | None          # actual size on disk (None when absent)
    expected_size: int | None
    expected_sha256: str | None
    sha256: str | None       # computed only when verified=True or mismatch known
    gz: bool
    partial_bytes: int
    problem: str | None = None


@dataclass
class ModelStatus:
    engine_id: str
    model_id: str
    name: str | None
    default: bool
    installed: bool
    complete: bool
    license: str | None
    commercial_use: bool | None
    dir: str
    files: list[FileStatus] = field(default_factory=list)
    problem: str | None = None

    @property
    def total_bytes(self) -> int:
        return sum(f.expected_size or 0 for f in self.files)

    def to_dict(self) -> dict[str, Any]:
        return {
            "engine_id": self.engine_id,
            "model_id": self.model_id,
            "name": self.name,
            "default": self.default,
            "installed": self.installed,
            "complete": self.complete,
            "license": self.license,
            "commercial_use": self.commercial_use,
            "dir": self.dir,
            "total_bytes": self.total_bytes,
            "problem": self.problem,
            "files": [
                {
                    "name": f.name,
                    "present": f.present,
                    "verified": f.verified,
                    "size": f.size,
                    "expected_size": f.expected_size,
                    "expected_sha256": f.expected_sha256,
                    "sha256": f.sha256,
                    "gz": f.gz,
                    "partial_bytes": f.partial_bytes,
                    "problem": f.problem,
                }
                for f in self.files
            ],
        }


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(CHUNK_SIZE * 4)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def is_gzip_file(path: Path) -> bool:
    try:
        with open(path, "rb") as f:
            return f.read(2) == GZIP_MAGIC
    except OSError:
        return False


def _sha256_and_size(path: Path) -> tuple[str, int]:
    h = hashlib.sha256()
    n = 0
    with open(path, "rb") as f:
        while True:
            chunk = f.read(CHUNK_SIZE * 4)
            if not chunk:
                break
            n += len(chunk)
            h.update(chunk)
    return h.hexdigest(), n


def _uncompressed_digest(path: Path) -> tuple[str, int]:
    u_digest = hashlib.sha256()
    u_size = 0
    with gzip.open(path, "rb") as f:
        while True:
            chunk = f.read(CHUNK_SIZE * 4)
            if not chunk:
                break
            u_size += len(chunk)
            u_digest.update(chunk)
    return u_digest.hexdigest(), u_size


def _check_sha(actual: str, expected: str | None, actual_size: int, expected_size: int | None,
                prefix: str = "") -> str | None:
    if expected_size is not None and actual_size != expected_size:
        return f"{prefix}size {actual_size} != expected {expected_size}"
    if expected:
        exp = expected.lower()
        if not SHA256_RE.match(exp):
            return f"manifest {prefix}sha256 is not a valid 64-hex digest: {expected!r}"
        if actual != exp:
            return f"{prefix}sha256 {actual} != expected {exp}"
    return None


def verify_file(path: Path, spec: ModelFile) -> tuple[bool, str | None, str | None]:
    """Verify `path` as a *source* file (downloaded/imported bytes) against the manifest spec.

    Returns (ok, computed_sha256, problem). When the manifest declares
    `uncompressed_sha256`/`uncompressed_size`, the gzip stream is decompressed and verified as
    well (docs/decisions/009).
    """
    if not path.is_file():
        return False, None, "file missing"
    digest, size = _sha256_and_size(path)
    problem = _check_sha(digest, spec.sha256, size, spec.size)
    if problem:
        return False, digest, problem
    if spec.uncompressed_sha256 or spec.uncompressed_size:
        if not is_gzip_file(path):
            return False, digest, "file is not gzip but manifest declares uncompressed_sha256/size"
        try:
            u_digest, u_size = _uncompressed_digest(path)
        except (OSError, EOFError) as e:
            return False, digest, f"gzip decompress failed: {e}"
        problem = _check_sha(
            u_digest, spec.uncompressed_sha256, u_size, spec.uncompressed_size, prefix="uncompressed "
        )
        if problem:
            return False, digest, problem
    return True, digest, None


def verify_stored(path: Path, spec: ModelFile) -> tuple[bool, str | None, str | None]:
    """Verify `path` as stored on disk (after finalization).

    - File names ending in `.gz` are stored compressed: full source verification applies.
    - Other names that declare `uncompressed_sha256`/`uncompressed_size` are stored
      decompressed: the plain content is verified against the uncompressed fields.
    - Everything else is stored verbatim: source verification applies.
    """
    if not path.is_file():
        return False, None, "file missing"
    if not spec.name.lower().endswith(".gz") and (spec.uncompressed_sha256 or spec.uncompressed_size):
        digest, size = _sha256_and_size(path)
        problem = _check_sha(
            digest, spec.uncompressed_sha256, size, spec.uncompressed_size, prefix="uncompressed "
        )
        return problem is None, digest, problem
    return verify_file(path, spec)


def _verify_source(path: Path, spec: ModelFile) -> tuple[str | None, str | None, str | None]:
    """Classify a source file: ("compressed"|"plain", digest, problem).

    "compressed" means the file matches `sha256`/`size` (the source representation);
    "plain" means it matches `uncompressed_sha256`/`uncompressed_size` (already decompressed).
    """
    digest, size = _sha256_and_size(path)
    if _check_sha(digest, spec.sha256, size, spec.size) is None:
        return "source", digest, None
    if (spec.uncompressed_sha256 or spec.uncompressed_size) and _check_sha(
        digest, spec.uncompressed_sha256, size, spec.uncompressed_size
    ) is None:
        return "plain", digest, None
    problem = _check_sha(digest, spec.sha256, size, spec.size)
    if spec.uncompressed_sha256 or spec.uncompressed_size:
        u = _check_sha(digest, spec.uncompressed_sha256, size, spec.uncompressed_size, prefix="uncompressed ")
        problem = f"{problem}; or {u}" if problem else u
    return None, digest, problem


def finalize_source(part: Path, target: Path, spec: ModelFile) -> str:
    """Validate `part` as a source file and atomically move (or decompress) it to `target`.

    Returns the sha256 of the stored file. Raises DomainError on mismatch.
    """
    kind, digest, problem = _verify_source(part, spec)
    if kind is None:
        raise DomainError(
            ErrorCode.MODEL_LOAD_FAILED,
            f"file `{spec.name}` does not match the manifest: {problem}",
        )
    is_gz_name = spec.name.lower().endswith(".gz")
    if is_gz_name:
        if kind != "source":
            raise DomainError(
                ErrorCode.MODEL_LOAD_FAILED,
                f"file `{spec.name}` must be the gzip source described by sha256/size in the manifest",
            )
        os.replace(part, target)
        return digest
    if kind == "source" and is_gzip_file(part):
        if not (spec.uncompressed_sha256 or spec.uncompressed_size):
            raise DomainError(
                ErrorCode.MODEL_LOAD_FAILED,
                f"source for `{spec.name}` is gzip but the manifest has no uncompressed_sha256/size",
            )
        tmp_out = target.with_name(target.name + ".gunzip.tmp")
        try:
            with gzip.open(part, "rb") as src, open(tmp_out, "wb") as dst:
                shutil.copyfileobj(src, dst, CHUNK_SIZE * 4)
        except (OSError, EOFError) as e:
            tmp_out.unlink(missing_ok=True)
            raise DomainError(
                ErrorCode.MODEL_LOAD_FAILED, f"could not decompress `{spec.name}`: {e}"
            ) from e
        part.unlink(missing_ok=True)
        os.replace(tmp_out, target)
    else:
        os.replace(part, target)
    ok, stored_digest, problem = verify_stored(target, spec)
    if not ok:
        target.unlink(missing_ok=True)
        raise DomainError(
            ErrorCode.MODEL_LOAD_FAILED,
            f"stored `{spec.name}` failed verification: {problem}",
        )
    return stored_digest or digest


class ModelManager:
    def __init__(self, db: Any, models_dir: Path):
        self.db = db
        self.models_dir = Path(models_dir)
        self._locks: dict[tuple[str, str], asyncio.Lock] = {}
        self._active: set[tuple[str, str]] = set()
        # Verification cache keyed by file path: (size, mtime_ns, sha256, uncompressed_sha256)
        # -> (ok, digest, problem). Hashing a 150MB model on every /api/models poll or job start
        # made status checks very expensive; a file is re-hashed only when it changes.
        self._verify_cache: dict[
            str, tuple[tuple[int, int, str | None, str | None], bool, str | None, str | None]
        ] = {}

    def _verify_cached(self, path: Path, spec: ModelFile) -> tuple[bool, str | None, str | None]:
        try:
            st = path.stat()
        except OSError:
            self._verify_cache.pop(str(path), None)
            return False, None, "file missing"
        key = (st.st_size, st.st_mtime_ns, spec.sha256, spec.uncompressed_sha256)
        cached = self._verify_cache.get(str(path))
        if cached is not None and cached[0] == key:
            return cached[1], cached[2], cached[3]
        ok, digest, problem = verify_stored(path, spec)
        self._verify_cache[str(path)] = (key, ok, digest, problem)
        return ok, digest, problem

    def _invalidate(self, path: Path) -> None:
        self._verify_cache.pop(str(path), None)

    # ---- layout ----
    def model_dir(self, engine_id: str, model_id: str) -> Path:
        if not ENGINE_ID_RE.match(engine_id):
            raise DomainError(ErrorCode.INVALID_REQUEST, f"invalid engine id: {engine_id!r}")
        if not is_safe_relative_name(model_id):
            raise DomainError(ErrorCode.INVALID_REQUEST, f"invalid model id: {model_id!r}")
        return self.models_dir / engine_id / model_id

    def file_path(self, engine_id: str, model_id: str, file_name: str) -> Path:
        if not is_safe_relative_name(file_name):
            raise DomainError(ErrorCode.INVALID_REQUEST, f"invalid model file name: {file_name!r}")
        base = self.model_dir(engine_id, model_id)
        target = (base / file_name).resolve()
        if base.resolve() not in target.parents:
            raise DomainError(ErrorCode.INVALID_REQUEST, "model file escapes the model directory")
        return target

    @staticmethod
    def _part_path(target: Path) -> Path:
        return target.with_name(target.name + ".part")

    # ---- status ----
    def _file_status(self, engine_id: str, model_id: str, spec: ModelFile) -> FileStatus:
        target = self.file_path(engine_id, model_id, spec.name)
        part = self._part_path(target)
        part_bytes = part.stat().st_size if part.is_file() else 0
        gz = spec.name.lower().endswith(".gz")
        if not target.is_file():
            return FileStatus(
                name=spec.name,
                present=False,
                verified=False,
                path=str(target),
                size=None,
                expected_size=spec.size,
                expected_sha256=spec.sha256,
                sha256=None,
                gz=gz,
                partial_bytes=part_bytes,
                problem=None,
            )
        actual = target.stat().st_size
        ok, digest, problem = self._verify_cached(target, spec)
        return FileStatus(
            name=spec.name,
            present=True,
            verified=ok,
            path=str(target),
            size=actual,
            expected_size=spec.size,
            expected_sha256=spec.sha256,
            sha256=digest,
            gz=gz,
            partial_bytes=part_bytes,
            problem=problem,
        )

    def model_status(self, descriptor: EngineDescriptor, model: ModelSpec) -> ModelStatus:
        eid = descriptor.id
        files = [self._file_status(eid, model.id, f) for f in model.files]
        installed = bool(files) and all(f.present for f in files)
        complete = bool(files) and all(f.present and f.verified for f in files)
        problems = [f"{f.name}: {f.problem}" for f in files if f.problem]
        problem = "; ".join(problems) if problems else None
        if not files:
            problem = "manifest declares no files"
        return ModelStatus(
            engine_id=eid,
            model_id=model.id,
            name=model.name,
            default=model.default,
            installed=installed,
            complete=complete,
            license=model.license,
            commercial_use=model.commercial_use,
            dir=str(self.model_dir(eid, model.id)),
            files=files,
            problem=problem,
        )

    def engine_models(self, descriptor: EngineDescriptor) -> list[ModelStatus]:
        return [self.model_status(descriptor, m) for m in descriptor.manifest.models]

    def find_model(self, descriptor: EngineDescriptor, model_id: str | None) -> tuple[ModelSpec | None, bool]:
        """(ModelSpec, is_default) for `model_id` or the manifest default."""
        m = descriptor.manifest
        if not m.models:
            return None, False
        if model_id is None:
            for mod in m.models:
                if mod.default:
                    return mod, True
            return m.models[0], True
        for mod in m.models:
            if mod.id == model_id:
                return mod, False
        return None, False

    def default_model_dir(self, descriptor: EngineDescriptor, model_id: str | None) -> str | None:
        """Storage directory for a model when one is declared in the manifest."""
        spec, _ = self.find_model(descriptor, model_id)
        if spec is None:
            return None
        return str(self.model_dir(descriptor.id, spec.id))

    def model_dir_if_installed(self, descriptor: EngineDescriptor, model_id: str | None) -> str | None:
        """Existing model directory only when the model is completely installed and verified."""
        spec, _ = self.find_model(descriptor, model_id)
        if spec is None or not spec.files:
            return None
        st = self.model_status(descriptor, spec)
        return st.dir if st.complete else None

    # ---- state persistence ----
    def _set_state(
        self,
        engine_id: str,
        model_id: str,
        state: str,
        total: int | None = None,
        downloaded: int | None = None,
        error: str | None = None,
    ) -> None:
        with self.db.lock, self.db.conn:
            self.db.conn.execute(
                "INSERT INTO model_state(engine_id, model_id, state, total_bytes, downloaded_bytes, error, updated_at) "
                "VALUES (?,?,?,?,?,?,?) ON CONFLICT(engine_id, model_id) DO UPDATE SET "
                "state=excluded.state, total_bytes=excluded.total_bytes, "
                "downloaded_bytes=excluded.downloaded_bytes, error=excluded.error, updated_at=excluded.updated_at",
                (engine_id, model_id, state, total, downloaded, error, int(time.time())),
            )

    def get_state(self, engine_id: str, model_id: str) -> dict[str, Any]:
        with self.db.lock:
            row = self.db.conn.execute(
                "SELECT * FROM model_state WHERE engine_id=? AND model_id=?", (engine_id, model_id)
            ).fetchone()
        if row is None:
            return {"state": "idle", "total_bytes": None, "downloaded_bytes": None, "error": None}
        return dict(row)

    def is_active(self, engine_id: str, model_id: str) -> bool:
        return (engine_id, model_id) in self._active

    # ---- import from a local file ----
    def import_file(
        self,
        descriptor: EngineDescriptor,
        model_id: str,
        file_name: str,
        source_path: str,
    ) -> FileStatus:
        """Copy a local file into the model dir and verify it against the manifest."""
        spec, _ = self.find_model(descriptor, model_id)
        if spec is None:
            raise DomainError(ErrorCode.INVALID_MODEL, f"unknown model `{model_id}`")
        fspec = next((f for f in spec.files if f.name == file_name), None)
        if fspec is None:
            raise DomainError(
                ErrorCode.INVALID_MODEL, f"model `{model_id}` has no file `{file_name}`"
            )
        src = Path(source_path)
        if not str(source_path).strip():
            raise DomainError(ErrorCode.INVALID_REQUEST, "source_path is required")
        if not src.exists():
            raise DomainError(ErrorCode.INVALID_INPUT, f"source file not found: {src}")
        if not src.is_file():
            raise DomainError(ErrorCode.INVALID_INPUT, f"source is not a regular file: {src}")
        if src.stat().st_size == 0:
            raise DomainError(ErrorCode.INVALID_INPUT, f"source file is empty: {src}")
        # Reject symlinks pointing to something we won't read anyway (we only read regular files).
        try:
            src = src.resolve(strict=True)
        except OSError as e:
            raise DomainError(ErrorCode.INVALID_INPUT, f"cannot resolve source: {e}") from e
        target = self.file_path(descriptor.id, model_id, file_name)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(target.name + ".import.tmp")
        try:
            shutil.copyfile(src, tmp)
        except OSError as e:
            tmp.unlink(missing_ok=True)
            raise DomainError(ErrorCode.ARTIFACT_WRITE_FAILED, f"could not copy file: {e}") from e
        try:
            digest = finalize_source(tmp, target, fspec)
        except DomainError as e:
            tmp.unlink(missing_ok=True)
            raise DomainError(ErrorCode.INVALID_MODEL, e.message) from e
        self._part_path(target).unlink(missing_ok=True)
        self._invalidate(target)
        log.info("imported model file %s/%s/%s from %s (sha256=%s)", descriptor.id, model_id, file_name, src, digest)
        return self._file_status(descriptor.id, model_id, fspec)

    # ---- import from a model pack (zip) ----
    def import_zip(
        self,
        descriptor: EngineDescriptor,
        model_id: str,
        zip_path: str,
        max_bytes: int | None = None,
    ) -> ModelStatus:
        """Install a model from a zip "model pack".

        The archive may store each manifest file either at the archive root or inside one
        top-level folder (e.g. `microscopy/reader.onnx`). Entries are matched against the
        model's manifest file names; each file is validated (size/sha256, .gz rules) before it
        is moved into place, and extra/unknown entries are ignored. If any manifest file is
        missing or fails verification the model is reported incomplete by `model_status`.
        """
        spec, _ = self.find_model(descriptor, model_id)
        if spec is None:
            raise DomainError(ErrorCode.INVALID_MODEL, f"unknown model `{model_id}`")
        if not spec.files:
            raise DomainError(ErrorCode.INVALID_MODEL, f"model `{spec.id}` declares no files")
        src = Path(zip_path)
        if not str(zip_path).strip():
            raise DomainError(ErrorCode.INVALID_REQUEST, "zip path is required")
        if not src.is_file():
            raise DomainError(ErrorCode.INVALID_INPUT, f"zip file not found: {src}")
        if max_bytes is not None and src.stat().st_size > max_bytes:
            raise DomainError(
                ErrorCode.RESOURCE_EXHAUSTED,
                f"zip file is larger than the {max_bytes} byte limit",
            )
        try:
            zf = zipfile.ZipFile(src)
        except (zipfile.BadZipFile, OSError) as e:
            raise DomainError(ErrorCode.INVALID_INPUT, f"not a valid zip file: {e}") from e
        with zf:
            infos = [i for i in zf.infolist() if not i.is_dir()]
            if len(infos) > MAX_PACK_FILES:
                raise DomainError(
                    ErrorCode.INVALID_INPUT, f"model pack has too many files ({len(infos)} > {MAX_PACK_FILES})"
                )
            total = sum(i.file_size for i in infos)
            if total > MAX_PACK_UNCOMPRESSED_BYTES:
                raise DomainError(
                    ErrorCode.INVALID_INPUT,
                    f"model pack is too large uncompressed ({total} bytes)",
                )
            # Split every member into path segments; skip unsafe entries entirely.
            segmented: list[tuple[tuple[str, ...], zipfile.ZipInfo]] = []
            for info in infos:
                parts = tuple(
                    p for p in info.filename.replace("\\", "/").split("/") if p not in ("", ".")
                )
                if not parts or any(p == ".." for p in parts):
                    continue
                if info.flag_bits & 0x1:
                    raise DomainError(
                        ErrorCode.INVALID_INPUT, f"model pack member is encrypted: {info.filename}"
                    )
                segmented.append((parts, info))
            # Map manifest file name -> zip member: exact path at the root, or the same path
            # under exactly one leading folder (e.g. `microscopy/reader.onnx`).
            by_name: dict[str, zipfile.ZipInfo] = {}
            for fspec in spec.files:
                want = tuple(fspec.name.split("/"))
                exact = [info for parts, info in segmented if parts == want]
                nested = [info for parts, info in segmented if len(parts) == len(want) + 1 and parts[1:] == want]
                if exact:
                    by_name[fspec.name] = exact[0]
                elif nested:
                    by_name[fspec.name] = nested[0]
            missing = [f.name for f in spec.files if f.name not in by_name]
            if missing:
                raise DomainError(
                    ErrorCode.INVALID_MODEL,
                    "model pack is missing files: " + ", ".join(missing),
                )
            imported: list[str] = []
            for fspec in spec.files:
                info = by_name[fspec.name]
                if info.file_size > MAX_PACK_FILE_BYTES:
                    raise DomainError(
                        ErrorCode.INVALID_INPUT, f"model pack member is too large: {fspec.name}"
                    )
                if info.file_size == 0:
                    raise DomainError(ErrorCode.INVALID_INPUT, f"model pack member is empty: {fspec.name}")
                target = self.file_path(descriptor.id, spec.id, fspec.name)
                target.parent.mkdir(parents=True, exist_ok=True)
                tmp = target.with_name(target.name + ".zip.tmp")
                try:
                    with zf.open(info) as zin, open(tmp, "wb") as zout:
                        shutil.copyfileobj(zin, zout, CHUNK_SIZE)
                except (zipfile.BadZipFile, OSError, RuntimeError) as e:
                    tmp.unlink(missing_ok=True)
                    raise DomainError(
                        ErrorCode.INVALID_INPUT, f"could not extract `{fspec.name}`: {e}"
                    ) from e
                try:
                    digest = finalize_source(tmp, target, fspec)
                except DomainError as e:
                    tmp.unlink(missing_ok=True)
                    raise DomainError(ErrorCode.INVALID_MODEL, e.message) from e
                self._part_path(target).unlink(missing_ok=True)
                self._invalidate(target)
                imported.append(f"{fspec.name} (sha256={digest})")
                log.info(
                    "imported model file %s/%s/%s from model pack %s", descriptor.id, spec.id, fspec.name, src
                )
        status = self.model_status(descriptor, spec)
        if status.complete:
            self._set_state(descriptor.id, spec.id, "installed", status.total_bytes, status.total_bytes)
        elif status.problem:
            self._set_state(
                descriptor.id, spec.id, "error", status.total_bytes, None, error=status.problem
            )
        else:
            # Some manifest files are still missing; nothing is wrong with the ones installed.
            self._set_state(descriptor.id, spec.id, "partial", status.total_bytes, None)
        return status

    # ---- download with resume ----
    def _lock(self, key: tuple[str, str]) -> asyncio.Lock:
        if key not in self._locks:
            self._locks[key] = asyncio.Lock()
        return self._locks[key]

    async def download_model(
        self,
        descriptor: EngineDescriptor,
        model_id: str | None,
        *,
        file_name: str | None = None,
        client: httpx.AsyncClient | None = None,
        timeout: float = 60.0,
    ) -> ModelStatus:
        """Download all files of `model_id` (or one file) with resume + sha256 verification."""
        spec, _ = self.find_model(descriptor, model_id)
        if spec is None:
            raise DomainError(ErrorCode.INVALID_MODEL, f"unknown model `{model_id}`")
        if not spec.files:
            raise DomainError(ErrorCode.INVALID_MODEL, f"model `{spec.id}` declares no files")
        files = list(spec.files)
        if file_name is not None:
            files = [f for f in files if f.name == file_name]
            if not files:
                raise DomainError(ErrorCode.INVALID_MODEL, f"model `{spec.id}` has no file `{file_name}`")
        key = (descriptor.id, spec.id)
        if key in self._active:
            raise DomainError(ErrorCode.BUSY, f"model `{spec.id}` is already being downloaded")
        self._active.add(key)
        total = sum(f.size or 0 for f in files)
        downloaded_so_far = 0
        try:
            async with self._lock(key):
                own_client = client is None
                if own_client:
                    client = httpx.AsyncClient(
                        follow_redirects=True,
                        headers={"User-Agent": USER_AGENT},
                        timeout=httpx.Timeout(timeout, connect=15.0),
                    )
                try:
                    for fspec in files:
                        self._set_state(descriptor.id, spec.id, "downloading", total, downloaded_so_far)
                        await self._download_one(descriptor.id, spec.id, fspec, client)
                        downloaded_so_far += fspec.size or 0
                        self._set_state(descriptor.id, spec.id, "downloading", total, downloaded_so_far)
                except DomainError as e:
                    self._set_state(
                        descriptor.id, spec.id, "error", total, downloaded_so_far, error=e.message
                    )
                    raise
                finally:
                    if own_client:
                        await client.aclose()
                status = await asyncio.to_thread(self.model_status, descriptor, spec)
                if status.complete:
                    self._set_state(descriptor.id, spec.id, "installed", total, total)
                elif status.problem:
                    self._set_state(
                        descriptor.id,
                        spec.id,
                        "error",
                        total,
                        downloaded_so_far,
                        error=status.problem,
                    )
                else:
                    # e.g. a single file was requested and other manifest files are missing.
                    self._set_state(
                        descriptor.id, spec.id, "partial", total, downloaded_so_far
                    )
                return status
        finally:
            self._active.discard(key)

    async def _download_one(
        self,
        engine_id: str,
        model_id: str,
        fspec: ModelFile,
        client: httpx.AsyncClient,
    ) -> None:
        target = self.file_path(engine_id, model_id, fspec.name)
        target.parent.mkdir(parents=True, exist_ok=True)
        # Already present and valid -> nothing to download.
        if target.is_file():
            ok, _, _ = self._verify_cached(target, fspec)
            if ok:
                self._part_path(target).unlink(missing_ok=True)
                return
            target.unlink()
        if not fspec.url:
            raise DomainError(
                ErrorCode.MODEL_NOT_FOUND,
                f"file `{fspec.name}` has no url in the manifest; use local import instead",
            )
        if not fspec.url.lower().startswith(("http://", "https://")):
            raise DomainError(
                ErrorCode.INVALID_MODEL, f"unsupported url for `{fspec.name}`: {fspec.url}"
            )
        part = self._part_path(target)
        existing = part.stat().st_size if part.is_file() else 0
        if fspec.size is not None and existing > fspec.size:
            part.unlink()
            existing = 0
        headers: dict[str, str] = {}
        if existing > 0:
            headers["Range"] = f"bytes={existing}-"
        try:
            async with client.stream("GET", fspec.url, headers=headers) as resp:
                if resp.status_code in (200, 206):
                    mode = "ab"
                    if resp.status_code == 200 and existing > 0:
                        # Server ignored Range: restart from scratch.
                        mode = "wb"
                        existing = 0
                    elif resp.status_code == 206:
                        cr = resp.headers.get("content-range", "")
                        # Verify the server resumes at the requested offset.
                        m = re.match(r"bytes\s+(\d+)-", cr)
                        if m and int(m.group(1)) != existing:
                            raise DomainError(
                                ErrorCode.PROTOCOL_ERROR,
                                f"server resumed at {m.group(1)} instead of {existing}",
                            )
                    with open(part, mode) as f:
                        async for chunk in resp.aiter_bytes(CHUNK_SIZE):
                            f.write(chunk)
                elif resp.status_code == 416 and existing > 0:
                    # Already complete on disk: verify below.
                    pass
                elif resp.status_code == 404:
                    raise DomainError(
                        ErrorCode.MODEL_NOT_FOUND, f"file not found on server (404): {fspec.name}"
                    )
                else:
                    raise DomainError(
                        ErrorCode.RUNTIME_ERROR,
                        f"download of `{fspec.name}` failed: HTTP {resp.status_code}",
                    )
        except httpx.HTTPError as e:
            raise DomainError(
                ErrorCode.RUNTIME_ERROR, f"download of `{fspec.name}` failed: {e}"
            ) from e
        try:
            digest = finalize_source(part, target, fspec)
        except DomainError:
            # Keep the .part only when it is a short transfer that may be resumable;
            # a hash mismatch on a complete size means the content is wrong: delete it.
            part_size = part.stat().st_size if part.is_file() else 0
            expected = fspec.size if fspec.uncompressed_sha256 is None else max(fspec.size or 0, 0)
            if expected is not None and part_size >= expected:
                part.unlink(missing_ok=True)
            raise
        self._invalidate(target)
        log.info(
            "downloaded model file %s/%s/%s (%d bytes, sha256=%s)",
            engine_id, model_id, fspec.name, target.stat().st_size if target.is_file() else 0, digest,
        )

    # ---- helpers for tests / UI ----
    def installed_dir_for(self, manifest: EngineManifest) -> dict[str, str]:
        return {m.id: str(self.model_dir(manifest.id, m.id)) for m in manifest.models}


def parse_manifest_models(raw: dict[str, Any]) -> list[ModelSpec]:
    return [ModelSpec.from_dict(m) for m in (raw.get("models") or [])]


def model_status_json(descriptor: EngineDescriptor, manager: ModelManager) -> list[dict[str, Any]]:
    return [st.to_dict() for st in manager.engine_models(descriptor)]
