"""Application state shared by routers and WebSocket handlers."""
from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..config import Settings
from ..domain.errors import (
    DomainError,
    ErrorCode,
    InvalidInputError,
    ProtocolError,
)
from ..domain.job import Job, JobStatus, new_job_id
from ..infrastructure.registry import EngineRegistry
from ..infrastructure.supervisor import Supervisor, _engine_env

log = logging.getLogger("avakit.state")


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


async def run_job_task(
    state: AppState, job: Job, inputs: list[dict[str, Any]], model_dir: str | None
) -> None:
    """Execute one job to a terminal state, publishing job events to WebSocket subscribers."""
    publish = state.events.publish
    try:
        async with state.semaphore:
            job.status = JobStatus.RUNNING
            publish({"event": "job://started", "job": job.to_dict()})
            descriptor = state.engines.get(job.engine_id)
            model_id = job.model_id or descriptor.manifest.default_model_id() or "default"
            ep = await state.supervisor.load(descriptor, model_id, model_dir or "")
            cancel_event = state.job_cancel.setdefault(job.id, asyncio.Event())

            def on_message(frame):
                publish(
                    {
                        "event": f"job://{frame.type}",
                        "job_id": job.id,
                        "header": frame.header,
                    }
                )

            def on_audio_out(samples: list[float], rate: int) -> None:
                job.audio_out.extend(samples)
                job.audio_rate = rate
                publish({"event": "job://audio", "job_id": job.id, "rate": rate, "samples": len(samples)})

            res = await state.supervisor.run_job(
                ep,
                job.id,
                job.params,
                inputs,
                on_message=on_message,
                on_audio_out=on_audio_out,
                cancel_event=cancel_event,
            )
            job.partial_committed = res.get("committed", "")
            job.partial_provisional = res.get("provisional", "")
            if res["status"] == "done":
                job.result = res["result"]
                job.status = JobStatus.DONE
            elif res["status"] == "cancelled":
                job.status = JobStatus.CANCELLED
            else:
                job.status = JobStatus.ERROR
                job.error_code = res.get("error_code")
                job.error_message = res.get("error_message")
            if res.get("fatal"):
                await state.supervisor.kill(job.engine_id)
    except DomainError as e:
        job.status = JobStatus.ERROR
        job.error_code = e.code
        job.error_message = e.message
        log.warning("job %s failed: %s: %s", job.id, e.code, e.message)
        # engine crash -> kill process so next job restarts it
        if e.code == ErrorCode.ENGINE_CRASHED:
            await state.supervisor.kill(job.engine_id)
        elif e.code == ErrorCode.TIMEOUT:
            await state.supervisor.kill(job.engine_id)
    except Exception as e:  # noqa: BLE001
        job.status = JobStatus.ERROR
        job.error_code = ErrorCode.INTERNAL.value
        job.error_message = "internal error"
        log.exception("job %s crashed with unexpected error: %s", job.id, e)
    finally:
        job.finished_at = __import__("time").time()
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
