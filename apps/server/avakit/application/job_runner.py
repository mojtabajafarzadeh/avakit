"""Application layer: job execution use cases, event hub and state.

The presentation layer (`avakit.presentation.state`) re-exports these so routers stay thin.
Input preparation follows docs/architecture.md §6.3:
- audio inputs are decoded/resampled by ffmpeg to the rate declared in the engine manifest;
- PDF inputs are rendered by pypdfium2 at 200 DPI when the engine only accepts `image`
  (one engine job per page, results aggregated in the host);
- image inputs are passed to the engine as `file_in`.
"""
from __future__ import annotations

import asyncio
import logging
import shutil
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..config import Settings
from ..domain.artifact import Artifact, ArtifactKind
from ..domain.engine import EngineDescriptor
from ..domain.errors import (
    DomainError,
    ErrorCode,
    ResourceExhaustedError,
)
from ..domain.job import Job, JobStatus, new_job_id
from ..infrastructure.artifact_store import ArtifactStore
from ..infrastructure.audio_io import (
    SUPPORTED_AUDIO_EXT,
    SUPPORTED_IMAGE_EXT,
    decode_audio_to_f32,
    encode_f32_to_wav,
    render_pdf_pages,
)
from ..infrastructure.db import Database
from ..infrastructure.model_manager import ModelManager
from ..infrastructure.registry import EngineRegistry
from ..infrastructure.supervisor import Supervisor

log = logging.getLogger("avakit.jobs")


@dataclass
class EventHub:
    """Fan-out of JSON events to connected WebSocket clients (never blocks the caller)."""

    subscribers: set[asyncio.Queue] = field(default_factory=set)

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=256)
        self.subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self.subscribers.discard(q)

    def publish(self, event: dict[str, Any]) -> None:
        for q in list(self.subscribers):
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                log.warning("dropping UI event, websocket client too slow")


class AppState:
    def __init__(self, settings: Settings, token: str | None):
        self.settings = settings
        self.token = token
        self.engines = EngineRegistry(settings.data_dir / "engines")
        self.supervisor = Supervisor(
            log_dir=settings.data_dir / "logs",
            hello_timeout=settings.hello_timeout,
            load_timeout=settings.load_timeout,
            cancel_timeout=settings.cancel_timeout,
            shutdown_timeout=settings.shutdown_timeout,
        )
        self.events = EventHub()
        self.jobs: dict[str, Job] = {}
        self.job_tasks: dict[str, asyncio.Task] = {}
        self.job_cancel: dict[str, asyncio.Event] = {}
        self.semaphore = asyncio.Semaphore(settings.max_concurrent_jobs)
        self.tmp_dir = settings.data_dir / "tmp"
        self.db = Database(settings.data_dir / "avakit.db")
        self.artifacts = ArtifactStore(self.db, settings.data_dir / "artifacts")
        self.artifacts.artifacts_dir.mkdir(parents=True, exist_ok=True)
        self.models = ModelManager(self.db, settings.data_dir / "models")
        self.model_tasks: dict[tuple[str, str], asyncio.Task] = {}

    def close(self) -> None:
        self.db.close()


def audio_target_rate(descriptor: EngineDescriptor) -> int:
    for a in descriptor.manifest.accepts:
        if a.get("type") == "audio" and isinstance(a.get("rate"), int):
            return int(a["rate"])
    return 16000


def accepts_types(descriptor: EngineDescriptor) -> set[str]:
    return set(descriptor.manifest.accept_types())


def validate_file_input(path: Path, accepted: set[str]) -> None:
    if not path.is_file():
        raise DomainError(ErrorCode.INVALID_INPUT, f"file not found: {path}")
    if path.stat().st_size == 0:
        raise DomainError(ErrorCode.INVALID_INPUT, f"file is empty: {path}")
    ext = path.suffix.lower().lstrip(".")
    if ext in SUPPORTED_AUDIO_EXT:
        if "audio" not in accepted:
            raise DomainError(
                ErrorCode.INVALID_INPUT,
                f"engine does not accept audio (file {path.name})",
            )
        return
    if ext in SUPPORTED_IMAGE_EXT:
        if "image" not in accepted:
            raise DomainError(
                ErrorCode.INVALID_INPUT,
                f"engine does not accept image (file {path.name})",
            )
        return
    if ext == "pdf":
        if "pdf" not in accepted and "image" not in accepted:
            raise DomainError(
                ErrorCode.INVALID_INPUT,
                f"engine accepts neither pdf nor image (file {path.name})",
            )
        return
    raise DomainError(
        ErrorCode.INVALID_INPUT,
        f"unsupported file extension `.{ext}` (supported: {sorted(SUPPORTED_AUDIO_EXT | SUPPORTED_IMAGE_EXT | {'pdf'})})",
    )


async def _resolve_artifact_input(state: AppState, item: dict[str, Any]) -> dict[str, Any]:
    """Replace an `{"artifact_id": ...}` input with a concrete text/audio/file input."""
    if not item.get("artifact_id"):
        return item
    art = state.artifacts.get(str(item["artifact_id"]))
    if not art.valid:
        raise DomainError(ErrorCode.INVALID_INPUT, f"artifact `{art.id}` has no file on disk")
    if art.kind == ArtifactKind.TEXT:
        return {"type": "text", "text": art.text or "", "lang": item.get("lang")}
    if art.kind == ArtifactKind.AUDIO:
        return {
            "type": "audio",
            "path": art.path,
            "rate": item.get("rate") or 16000,
            "channels": item.get("channels") or 1,
        }
    if art.kind in (ArtifactKind.IMAGE, ArtifactKind.PDF):
        mime = art.mime or ("application/pdf" if art.kind == ArtifactKind.PDF else "image/png")
        return {"type": "file", "path": art.path, "mime": mime}
    raise DomainError(ErrorCode.INVALID_INPUT, f"unsupported artifact kind `{art.kind.value}`")


def _artifact_meta(
    job: Job,
    descriptor: EngineDescriptor,
    result: dict[str, Any],
    artifact_kind: ArtifactKind,
) -> dict[str, Any]:
    """meta_json for a job output artifact: engine/model/params plus kind-specific fields."""
    rmeta = result.get("meta") or {}
    meta: dict[str, Any] = {
        "engine_id": job.engine_id,
        "engine_kind": descriptor.manifest.kind,
        "model_id": job.model_id,
        "params": job.params,
    }
    if artifact_kind == ArtifactKind.AUDIO:
        meta["sample_rate"] = job.audio_rate or rmeta.get("sample_rate")
        meta["channels"] = 1
        meta["samples"] = len(job.audio_out)
        for k in ("input_rate", "input_samples", "output_samples"):
            if k in rmeta:
                meta[k] = rmeta[k]
    elif artifact_kind == ArtifactKind.TEXT:
        for k in ("language", "languages", "page_count"):
            if k in rmeta:
                meta[k] = rmeta[k]
        if result.get("segments"):
            meta["segments"] = result["segments"]
        if result.get("lines"):
            meta["lines"] = result["lines"]
    for k, v in rmeta.items():
        if k not in meta:
            meta[k] = v
    return meta


def _save_artifacts(
    state: AppState,
    job: Job,
    descriptor: EngineDescriptor,
    result: dict[str, Any],
) -> list[Artifact]:
    """Persist the done job's output as Artifact(s) and remember their ids on the job."""
    engine_kind = descriptor.manifest.kind
    created: list[Artifact] = []
    if engine_kind == "denoise" and job.audio_out:
        rate = job.audio_rate or 16000
        wav = encode_f32_to_wav(job.audio_out, rate)
        meta = _artifact_meta(job, descriptor, result, ArtifactKind.AUDIO)
        meta["duration_ms"] = int(round(len(job.audio_out) * 1000 / rate)) if rate else None
        art = state.artifacts.create(
            ArtifactKind.AUDIO,
            meta,
            data=wav,
            ext="wav",
            parent_id=job.parent_id,
            engine_id=job.engine_id,
            job_id=job.id,
            mime="audio/wav",
        )
        created.append(art)
    elif engine_kind == "tts" and job.audio_out:
        rate = job.audio_rate or 24000
        wav = encode_f32_to_wav(job.audio_out, rate)
        meta = _artifact_meta(job, descriptor, result, ArtifactKind.AUDIO)
        meta["duration_ms"] = int(round(len(job.audio_out) * 1000 / rate)) if rate else None
        if isinstance(result.get("text"), str):
            meta["source_text"] = result["text"]
        art = state.artifacts.create(
            ArtifactKind.AUDIO,
            meta,
            data=wav,
            ext="wav",
            parent_id=job.parent_id,
            engine_id=job.engine_id,
            job_id=job.id,
            mime="audio/wav",
        )
        created.append(art)
    elif engine_kind == "ocr" or (engine_kind == "stt"):
        text = result.get("text")
        if isinstance(text, str):
            meta = _artifact_meta(job, descriptor, result, ArtifactKind.TEXT)
            art = state.artifacts.create(
                ArtifactKind.TEXT,
                meta,
                text=text,
                parent_id=job.parent_id,
                engine_id=job.engine_id,
                job_id=job.id,
                mime="text/plain; charset=utf-8",
            )
            created.append(art)
    else:
        # Generic fallback for any other engine kind: text result -> text artifact.
        text = result.get("text")
        if isinstance(text, str):
            meta = _artifact_meta(job, descriptor, result, ArtifactKind.TEXT)
            art = state.artifacts.create(
                ArtifactKind.TEXT,
                meta,
                text=text,
                parent_id=job.parent_id,
                engine_id=job.engine_id,
                job_id=job.id,
                mime="text/plain; charset=utf-8",
            )
            created.append(art)
    job.artifact_id = created[0].id if created else None
    job.artifact_ids = [a.id for a in created]
    return created


async def prepare_single_inputs(
    state: AppState,
    descriptor: EngineDescriptor,
    inputs: list[dict[str, Any]],
    tmp_dir: Path,
) -> list[dict[str, Any]]:
    """Prepare inputs for one engine job (PDF expansion is handled by the caller)."""
    accepted = accepts_types(descriptor)
    prepared: list[dict[str, Any]] = []
    for item in inputs:
        item = await _resolve_artifact_input(state, item)
        t = item.get("type")
        if t == "text":
            prepared.append({"type": "text", "text": item.get("text", ""), "lang": item.get("lang")})
        elif t == "audio":
            path = Path(item.get("path", ""))
            validate_file_input(path, accepted)
            rate = audio_target_rate(descriptor)
            samples = await decode_audio_to_f32(path, rate, int(item.get("channels") or 1))
            prepared.append({"type": "audio", "samples": samples, "rate": rate, "channels": 1})
        elif t == "file":
            path = Path(item.get("path", ""))
            validate_file_input(path, accepted)
            prepared.append({"type": "file", "path": str(path), "mime": item.get("mime")})
        else:
            raise DomainError(ErrorCode.INVALID_INPUT, f"unknown input type `{t}`")
    return prepared


def effective_params(descriptor: EngineDescriptor, params: dict[str, Any]) -> dict[str, Any]:
    """Manifest defaults overlaid with the request params (unknown keys are passed through)."""
    out: dict[str, Any] = {}
    for key, schema in descriptor.manifest.params.items():
        if isinstance(schema, dict) and "default" in schema:
            out[key] = schema["default"]
    out.update(params or {})
    return out


def resolve_model_dir(
    state: AppState, descriptor: EngineDescriptor, model_id: str, model_dir: str | None
) -> str:
    """Explicit model_dir wins; otherwise use the ModelManager directory for declared models."""
    if model_dir:
        return model_dir
    spec, _ = state.models.find_model(descriptor, model_id)
    if spec is None:
        return ""
    if not spec.files:
        return str(state.models.model_dir(descriptor.id, spec.id))
    status = state.models.model_status(descriptor, spec)
    if status.complete:
        return status.dir
    raise DomainError(
        ErrorCode.MODEL_NOT_FOUND,
        f"model `{model_id}` of engine `{descriptor.id}` is not installed; download or import it on the /models page",
    )


async def run_job_task(
    state: AppState, job: Job, inputs: list[dict[str, Any]], model_dir: str | None
) -> None:
    """Execute one job to a terminal state, publishing job events to WebSocket subscribers."""
    publish = state.events.publish
    job_tmp: Path | None = None
    try:
        async with state.semaphore:
            job.status = JobStatus.RUNNING
            publish({"event": "job://started", "job": job.to_dict()})
            descriptor = state.engines.get(job.engine_id)
            model_id = job.model_id or descriptor.manifest.default_model_id() or "default"
            job.model_id = model_id
            job.params = effective_params(descriptor, job.params)
            resolved_model_dir = resolve_model_dir(state, descriptor, model_id, model_dir)
            cancel_event = state.job_cancel.setdefault(job.id, asyncio.Event())
            accepted = accepts_types(descriptor)
            inputs = [await _resolve_artifact_input(state, i) for i in inputs]

            # ---- expand PDF inputs when the engine accepts image but not pdf (§6.3) ----
            pdf_inputs = [
                i
                for i in inputs
                if i.get("type") == "file"
                and Path(i.get("path", "")).suffix.lower() == ".pdf"
            ]
            render_pdf = bool(pdf_inputs) and "pdf" not in accepted and "image" in accepted
            if render_pdf:
                if len(inputs) != 1:
                    raise DomainError(
                        ErrorCode.INVALID_REQUEST,
                        "a PDF input must be the only input of the job",
                    )
                state.tmp_dir.mkdir(parents=True, exist_ok=True)
                job_tmp = Path(
                    tempfile.mkdtemp(prefix=f"{job.id}-", dir=str(state.tmp_dir))
                )
                pdf_path = Path(pdf_inputs[0]["path"])
                validate_file_input(pdf_path, accepted)
                pages = await asyncio.to_thread(
                    render_pdf_pages, pdf_path, job_tmp, job.id
                )
                plans: list[tuple[int, list[dict[str, Any]]]] = [
                    (n + 1, [{"type": "file", "path": str(p), "mime": "image/png"}])
                    for n, p in enumerate(pages)
                ]
                page_count = len(plans)
            else:
                prepared = await prepare_single_inputs(state, descriptor, inputs, job_tmp or Path("."))
                plans = [(1, prepared)]
                page_count = 1

            ep = await state.supervisor.load(descriptor, model_id, resolved_model_dir)

            def on_message(frame):
                publish(
                    {"event": f"job://{frame.type}", "job_id": job.id, "header": frame.header}
                )

            def on_audio_out(samples: list[float], rate: int) -> None:
                job.audio_out.extend(samples)
                job.audio_rate = rate
                publish(
                    {
                        "event": "job://audio",
                        "job_id": job.id,
                        "rate": rate,
                        "samples": len(samples),
                    }
                )

            page_texts: list[str] = []
            all_lines: list[dict[str, Any]] = []
            last_res: dict[str, Any] = {}
            for page_no, page_inputs in plans:
                if cancel_event.is_set() and page_no > 1:
                    # Cancelled between PDF pages: previous pages are kept, job ends cancelled.
                    last_res = {"status": "cancelled"}
                    break
                page_job_id = (
                    f"{job.id}-p{page_no:03d}" if page_count > 1 else job.id
                )
                res = await state.supervisor.run_job(
                    ep,
                    page_job_id,
                    job.params,
                    page_inputs,
                    on_message=on_message,
                    on_audio_out=on_audio_out,
                    cancel_event=cancel_event,
                )
                last_res = res
                if res["status"] == "done":
                    r = res.get("result") or {}
                    if "text" in r and r["text"]:
                        page_texts.append(r["text"])
                    for line in r.get("lines") or []:
                        line = dict(line)
                        line["page"] = page_no
                        all_lines.append(line)
                    job.partial_committed = "\n\n".join(page_texts)
                    publish({"event": "job://progress", "job_id": job.id, "page": page_no, "page_count": page_count})
                else:
                    break

            job.partial_committed = last_res.get("committed", job.partial_committed)
            job.partial_provisional = last_res.get("provisional", "")
            status = last_res.get("status")
            if status == "done":
                last_result = last_res.get("result") or {}
                if page_count > 1:
                    job.result = {
                        "text": "\n\n".join(page_texts),
                        "segments": list(last_result.get("segments") or []),
                        "lines": all_lines,
                        "meta": {
                            **(last_result.get("meta") or {}),
                            "page_count": page_count,
                        },
                    }
                else:
                    job.result = last_result
                job.status = JobStatus.DONE
                try:
                    _save_artifacts(state, job, descriptor, job.result or {})
                except DomainError as e:
                    log.error("could not store artifact for job %s: %s", job.id, e.message)
                    job.artifact_error = e.message
            elif status == "cancelled":
                job.status = JobStatus.CANCELLED
            else:
                job.status = JobStatus.ERROR
                job.error_code = last_res.get("error_code")
                job.error_message = last_res.get("error_message")
            if last_res.get("fatal"):
                await state.supervisor.kill(job.engine_id)
    except DomainError as e:
        job.status = JobStatus.ERROR
        job.error_code = e.code
        job.error_message = e.message
        log.warning("job %s failed: %s: %s", job.id, e.code, e.message)
        if e.code in (ErrorCode.ENGINE_CRASHED, ErrorCode.TIMEOUT):
            await state.supervisor.kill(job.engine_id)
    except Exception as e:  # noqa: BLE001
        job.status = JobStatus.ERROR
        job.error_code = ErrorCode.INTERNAL.value
        job.error_message = "internal error"
        log.exception("job %s crashed with unexpected error: %s", job.id, e)
    finally:
        if job_tmp is not None:
            shutil.rmtree(job_tmp, ignore_errors=True)
        job.finished_at = time.time()
        state.job_cancel.pop(job.id, None)
        publish({"event": "job://terminal", "job": job.to_dict()})


def start_job(
    state: AppState,
    engine_id: str,
    model_id: str | None,
    model_dir: str | None,
    params: dict[str, Any],
    inputs: list[dict[str, Any]],
    parent_id: str | None = None,
) -> Job:
    if engine_id not in state.engines:
        state.engines.get(engine_id)  # raises EngineNotFoundError
    # Validate artifact references up front so the caller gets a synchronous 404.
    artifact_input_ids: list[str] = []
    for item in inputs:
        if item.get("artifact_id"):
            state.artifacts.get(str(item["artifact_id"]))
            artifact_input_ids.append(str(item["artifact_id"]))
    if parent_id is None and len(artifact_input_ids) == 1:
        # A job fed from a single Artifact is a derived artifact of it (PLAN §3.3).
        parent_id = artifact_input_ids[0]
    if parent_id is not None:
        state.artifacts.get(parent_id)
    job_id = new_job_id()
    job = Job(
        id=job_id, engine_id=engine_id, model_id=model_id, params=params, parent_id=parent_id
    )
    state.jobs[job_id] = job
    state.job_cancel[job_id] = asyncio.Event()
    task = asyncio.create_task(run_job_task(state, job, inputs, model_dir))
    state.job_tasks[job_id] = task

    def _cleanup(t: asyncio.Task) -> None:
        state.job_tasks.pop(job_id, None)

    task.add_done_callback(_cleanup)
    return job


def cancel_job(state: AppState, job_id: str) -> Job:
    job = state.jobs.get(job_id)
    if job is None:
        raise DomainError(ErrorCode.INVALID_REQUEST, f"job `{job_id}` not found")
    ev = state.job_cancel.get(job_id)
    if ev is not None and job.status in (JobStatus.QUEUED, JobStatus.RUNNING):
        ev.set()
    return job


def artifact_accepts_target(descriptor: EngineDescriptor, artifact: Artifact) -> bool:
    """True when `descriptor` can accept `artifact` directly or after a general host conversion.

    - text -> engine accepts text
    - audio -> engine accepts audio
    - image -> engine accepts image
    - pdf -> engine accepts pdf, or accepts image (host renders pages at 200 DPI, §6.3)
    """
    accepted = accepts_types(descriptor)
    if artifact.kind == ArtifactKind.TEXT:
        return "text" in accepted
    if artifact.kind == ArtifactKind.AUDIO:
        return "audio" in accepted
    if artifact.kind == ArtifactKind.IMAGE:
        return "image" in accepted
    if artifact.kind == ArtifactKind.PDF:
        return "pdf" in accepted or "image" in accepted
    return False


def check_artifact_target(descriptor: EngineDescriptor, artifact: Artifact) -> None:
    if not artifact.valid:
        raise DomainError(ErrorCode.INVALID_INPUT, f"artifact `{artifact.id}` has no file on disk")
    if not artifact_accepts_target(descriptor, artifact):
        raise DomainError(
            ErrorCode.INVALID_INPUT,
            f"engine `{descriptor.id}` does not accept artifact kind `{artifact.kind.value}`",
        )


def send_artifact_to_engine(
    state: AppState,
    artifact_id: str,
    engine_id: str,
    model_id: str | None = None,
    model_dir: str | None = None,
    params: dict[str, Any] | None = None,
) -> Job:
    """Use case SendArtifactTo: start a new job on `engine_id` with `artifact_id` as input."""
    artifact = state.artifacts.get(artifact_id)
    descriptor = state.engines.get(engine_id)
    check_artifact_target(descriptor, artifact)
    return start_job(
        state,
        engine_id,
        model_id,
        model_dir,
        params or {},
        [{"artifact_id": artifact.id}],
        parent_id=artifact.id,
    )
