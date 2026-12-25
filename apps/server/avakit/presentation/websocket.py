"""WebSocket endpoint `/ws`: pushes job events to connected UI clients."""
from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..domain.protocol import PROTOCOL_VERSION
from .state import AppState

router = APIRouter()


@router.websocket("/ws")
async def ws_events(ws: WebSocket):
    state: AppState = ws.app.state.avakit
    token = ws.query_params.get("token")
    from .security import token_valid

    if not token_valid(state.token, token):
        await ws.close(code=4401)
        return
    await ws.accept()
    q = state.events.subscribe()
    try:
        await ws.send_json({"event": "hello", "protocol": PROTOCOL_VERSION})
        while True:
            get_task = asyncio.create_task(q.get())
            recv_task = asyncio.create_task(ws.receive_text())
            done, pending = await asyncio.wait(
                {get_task, recv_task}, return_when=asyncio.FIRST_COMPLETED
            )
            for t in pending:
                t.cancel()
            if get_task in done:
                ev = get_task.result()
                await ws.send_text(json.dumps(ev, ensure_ascii=False))
            if recv_task in done:
                try:
                    recv_task.result()
                except WebSocketDisconnect:
                    break
    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001
        pass
    finally:
        state.events.unsubscribe(q)
