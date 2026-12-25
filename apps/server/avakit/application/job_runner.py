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
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..config import Settings
from ..domain.engine import EngineDescriptor
from ..domain.errors import (
    DomainError,
    ErrorCode,
    InvalidInputError,
    ResourceExhaustedError,
)
from ..domain.job import Job, JobStatus, new_job_id
from ..infrastructure.audio_io import (
    SUPPORTED_AUDIO_EXT,
    SUPPORTED_IMAGE_EXT,
    decode_audio_to_f32,
    render_pdf_pages,
)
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
            cancel_event = state.job_cancel.setdefault(job.id, asyncio.Event())
            accepted = accepts_types(descriptor)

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

            ep = await state.supervisor.load(descriptor, model_id, model_dir or "")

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
) -> Job:
    if engine_id not in state.engines:
        state.engines.get(engine_id)  # raises EngineNotFoundError
    job_id = new_job_id()
    job = Job(id=job_id, engine_id=engine_id, model_id=model_id, params=params)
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
