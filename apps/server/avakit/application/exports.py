"""Export formats for job results (PLAN card 11: SRT/TXT/JSON).

- TXT: the result text.
- JSON: the full result JSON (pretty, UTF-8, not ASCII-escaped).
- SRT: from `segments` ([{start, end, text}]) or `lines` ([{box, text, page?}]) when the
  engine gives no timings; segments without timings (lines) get sequential 1-second cues so
  the file is still valid SRT.
"""
from __future__ import annotations

import io
import json
import wave
from typing import Any

from ..domain.errors import DomainError, ErrorCode

EXPORT_FORMATS = ("txt", "json", "srt")


def _srt_time(seconds: float) -> str:
    if seconds < 0:
        seconds = 0.0
    ms = int(round(seconds * 1000))
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def segments_for_srt(result: dict[str, Any] | None) -> list[dict[str, Any]]:
    result = result or {}
    segs = result.get("segments")
    if isinstance(segs, list) and segs:
        out = []
        for seg in segs:
            if not isinstance(seg, dict):
                continue
            text = str(seg.get("text", "")).strip()
            if not text:
                continue
            start = seg.get("start")
            end = seg.get("end")
            if not isinstance(start, (int, float)):
                start = 0.0
            if not isinstance(end, (int, float)) or end <= start:
                end = float(start) + 1.0
            out.append({"start": float(start), "end": float(end), "text": text})
        if out:
            return out
    lines = result.get("lines")
    if isinstance(lines, list) and lines:
        out = []
        for i, line in enumerate(lines):
            if not isinstance(line, dict):
                continue
            text = str(line.get("text", "")).strip()
            if not text:
                continue
            out.append({"start": float(i), "end": float(i + 1), "text": text})
        return out
    return []


def to_srt(result: dict[str, Any] | None) -> str:
    cues = segments_for_srt(result)
    blocks = []
    for i, c in enumerate(cues, 1):
        blocks.append(f"{i}\n{_srt_time(c['start'])} --> {_srt_time(c['end'])}\n{c['text']}\n")
    return "\n".join(blocks)


def export_result(result: dict[str, Any] | None, fmt: str) -> tuple[str, str]:
    """Return (content_type, body) for format in EXPORT_FORMATS."""
    fmt = (fmt or "txt").lower()
    if fmt not in EXPORT_FORMATS:
        raise DomainError(
            ErrorCode.INVALID_REQUEST, f"unknown export format `{fmt}` (use one of {EXPORT_FORMATS})"
        )
    result = result or {}
    if fmt == "json":
        return "application/json; charset=utf-8", json.dumps(result, ensure_ascii=False, indent=2)
    if fmt == "srt":
        return "application/x-subrip; charset=utf-8", to_srt(result)
    text = result.get("text")
    return "text/plain; charset=utf-8", text if isinstance(text, str) else ""


def wav_bytes_from_f32(samples: list[float], rate: int, channels: int = 1) -> bytes:
    """Encode mono f32 samples as 16-bit PCM WAV bytes (stdlib `wave`)."""
    if rate <= 0:
        raise DomainError(ErrorCode.INVALID_REQUEST, f"invalid sample rate: {rate}")
    clipped = [
        32767 if x >= 1.0 else (-32768 if x <= -1.0 else int(round(x * 32767)))
        for x in samples
    ]
    buf = io.BytesIO()
    w = wave.open(buf, "wb")
    w.setnchannels(channels)
    w.setsampwidth(2)
    w.setframerate(rate)
    w.writeframes(b"".join(int(v).to_bytes(2, "little", signed=True) for v in clipped))
    w.close()
    return buf.getvalue()
