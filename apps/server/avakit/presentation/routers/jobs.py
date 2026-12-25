"""Job endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Request

from ...domain.errors import ErrorCode, InvalidRequestError
from ..schemas import JobInput, StartJobRequest
from ..state import AppState, cancel_job, start_job

router = APIRouter(prefix="/api", tags=["jobs"])


def _resolve_inputs(inputs: list[JobInput]) -> list[dict]:
    out: list[dict] = []
    for item in inputs:
        if item.artifact_id:
            if item.type is not None and item.type not in ("text", "audio", "file"):
                raise InvalidRequestError(f"unknown input type `{item.type}`")
            out.append(
                {
                    "type": item.type,
                    "artifact_id": item.artifact_id,
                    "lang": item.lang,
                    "rate": item.rate,
                    "channels": item.channels,
                }
            )
            continue
        if item.type is None:
            raise InvalidRequestError("input requires `type` (or `artifact_id`)")
        if item.type == "text":
            if item.text is None:
                raise InvalidRequestError("text input requires `text`")
            out.append({"type": "text", "text": item.text, "lang": item.lang})
        elif item.type == "audio":
            if not item.path:
                raise InvalidRequestError("audio input requires `path`")
            out.append(
                {
                    "type": "audio",
                    "path": item.path,
                    "rate": item.rate or 16000,
                    "channels": item.channels or 1,
                }
            )
        elif item.type == "file":
            if not item.path:
                raise InvalidRequestError("file input requires `path`")
            out.append({"type": "file", "path": item.path, "mime": item.mime})
        else:
            raise InvalidRequestError(f"unknown input type `{item.type}`")
    return out


@router.post("/jobs")
async def create_job(req: StartJobRequest, request: Request):
    state: AppState = request.app.state.avakit
    inputs = _resolve_inputs(req.inputs)
    job = start_job(
        state, req.engine_id, req.model_id, req.model_dir, req.params, inputs, parent_id=req.parent_id
    )
    return job.to_dict()


@router.get("/jobs/{job_id}")
async def get_job(job_id: str, request: Request):
    state: AppState = request.app.state.avakit
    job = state.jobs.get(job_id)
    if job is None:
        raise InvalidRequestError(f"job `{job_id}` not found")
    return job.to_dict()


@router.post("/jobs/{job_id}/cancel")
async def cancel(job_id: str, request: Request):
    state: AppState = request.app.state.avakit
    job = cancel_job(state, job_id)
    return job.to_dict()


@router.get("/jobs")
async def list_jobs(request: Request):
    state: AppState = request.app.state.avakit
    return {"jobs": [j.to_dict() for j in state.jobs.values()]}
