"""AudioIO: ffmpeg decode/resample and pypdfium2 PDF rendering (docs/architecture.md §4, §6.3, decision 008).

All audio processing is done by `ffmpeg` (subprocess); PDF pages are rendered by `pypdfium2`.
No inference library is imported here.
"""
from __future__ import annotations

import asyncio
import logging
import shutil
import struct
import subprocess
from pathlib import Path
from typing import Any

from ..domain.errors import DomainError, ErrorCode, ResourceExhaustedError

log = logging.getLogger("avakit.audio_io")

# Limits (mission §7 and docs/architecture.md)
MAX_AUDIO_SECONDS = 30 * 60          # hard cap on decoded audio
MAX_PDF_PAGES = 200                   # hard cap on PDF pages per job
PDF_RENDER_DPI = 200                  # docs/architecture.md §6.3: 200 DPI
MAX_PDF_PAGE_PIXELS = 40_000_000      # ~40 MP per rendered page (A4 @ 200 DPI is ~3.9 MP)

SUPPORTED_AUDIO_EXT = {"wav", "mp3", "ogg", "opus", "flac", "m4a", "aac", "webm"}
SUPPORTED_IMAGE_EXT = {"png", "jpg", "jpeg", "webp", "tiff", "tif"}


class FfmpegNotFoundError(DomainError):
    def __init__(self):
        super().__init__(
            ErrorCode.RUNTIME_ERROR,
            "ffmpeg not found in PATH; install it with: sudo apt-get install -y ffmpeg",
        )


class PdfiumNotFoundError(DomainError):
    def __init__(self):
        super().__init__(
            ErrorCode.RUNTIME_ERROR,
            "pypdfium2 is not installed; install it with: pip install pypdfium2",
        )


def ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def encode_f32_to_wav(samples: list[float], rate: int, channels: int = 1) -> bytes:
    """Encode mono f32 samples as 16-bit PCM WAV bytes (stdlib `wave`)."""
    import io
    import wave

    if rate <= 0:
        raise DomainError(ErrorCode.INVALID_REQUEST, f"invalid sample rate: {rate}")
    buf = io.BytesIO()
    w = wave.open(buf, "wb")
    w.setnchannels(channels)
    w.setsampwidth(2)
    w.setframerate(rate)
    clipped = [
        32767 if x >= 1.0 else (-32768 if x <= -1.0 else int(round(x * 32767)))
        for x in samples
    ]
    w.writeframes(struct.pack(f"<{len(clipped)}h", *clipped))
    w.close()
    return buf.getvalue()


def ffprobe_duration(path: Path) -> float | None:
    """Duration in seconds from ffprobe, or None if unavailable/unknown."""
    exe = shutil.which("ffprobe")
    if exe is None:
        return None
    try:
        out = subprocess.run(
            [exe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        txt = out.stdout.strip()
        return float(txt) if txt and txt != "N/A" else None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None


async def decode_audio_to_f32(
    input_path: Path,
    target_rate: int,
    channels: int = 1,
    max_seconds: float = MAX_AUDIO_SECONDS,
) -> list[float]:
    """Decode any ffmpeg-supported audio file to mono f32 samples at `target_rate`."""
    if not Path(input_path).is_file():
        raise DomainError(ErrorCode.INVALID_INPUT, f"audio file not found: {input_path}")
    if not ffmpeg_available():
        raise FfmpegNotFoundError()
    if target_rate <= 0:
        raise DomainError(ErrorCode.INVALID_REQUEST, f"invalid target rate: {target_rate}")
    if channels != 1:
        raise DomainError(
            ErrorCode.INVALID_REQUEST, f"only mono (channels=1) is supported, got {channels}"
        )
    if Path(input_path).stat().st_size == 0:
        raise DomainError(ErrorCode.INVALID_INPUT, f"audio file is empty: {input_path}")
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin",
        "-i", str(input_path),
        "-vn", "-ac", "1", "-ar", str(target_rate), "-f", "f32le", "pipe:1",
    ]
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    assert proc.stdout is not None and proc.stderr is not None
    max_bytes = int(max_seconds * target_rate) * 4
    chunks: list[bytes] = []
    total = 0
    try:
        while True:
            chunk = await proc.stdout.read(1 << 16)
            if not chunk:
                break
            chunks.append(chunk)
            total += len(chunk)
            if total > max_bytes:
                proc.kill()
                await proc.wait()
                raise ResourceExhaustedError(
                    f"audio is longer than the {int(max_seconds)} second limit"
                )
        stderr = await proc.stderr.read()
        await proc.wait()
    finally:
        if proc.returncode is None:
            proc.kill()
            try:
                await proc.wait()
            except Exception:  # noqa: BLE001
                pass
    if proc.returncode != 0:
        msg = stderr.decode("utf-8", "replace").strip().splitlines()
        raise DomainError(
            ErrorCode.INVALID_INPUT,
            f"ffmpeg could not decode audio: {msg[-1] if msg else 'unknown error'}",
        )
    raw = b"".join(chunks)
    if not raw:
        raise DomainError(ErrorCode.INVALID_INPUT, "decoded audio is empty")
    n = len(raw) // 4
    return list(struct.unpack(f"<{n}f", raw[: n * 4]))


def pdf_page_count(path: Path) -> int:
    if not Path(path).is_file():
        raise DomainError(ErrorCode.INVALID_INPUT, f"PDF file not found: {path}")
    try:
        import pypdfium2 as pdfium
    except ImportError as e:
        raise PdfiumNotFoundError() from e
    try:
        doc = pdfium.PdfDocument(str(path))
    except Exception as e:  # noqa: BLE001
        raise DomainError(ErrorCode.INVALID_INPUT, f"cannot open PDF (corrupt or not a PDF): {e}") from e
    try:
        return len(doc)
    finally:
        doc.close()


def render_pdf_pages(
    pdf_path: Path,
    out_dir: Path,
    artifact_id: str,
    dpi: int = PDF_RENDER_DPI,
    max_pages: int = MAX_PDF_PAGES,
) -> list[Path]:
    """Render PDF pages to PNG at `dpi` named `<artifact-id>-p001.png`, ... (docs/architecture.md §6.3)."""
    pdf_path = Path(pdf_path)
    if not pdf_path.is_file():
        raise DomainError(ErrorCode.INVALID_INPUT, f"PDF file not found: {pdf_path}")
    try:
        import pypdfium2 as pdfium
    except ImportError as e:
        raise PdfiumNotFoundError() from e
    try:
        doc = pdfium.PdfDocument(str(pdf_path))
    except Exception as e:  # noqa: BLE001
        raise DomainError(ErrorCode.INVALID_INPUT, f"cannot open PDF (corrupt or not a PDF): {e}") from e
    try:
        n = len(doc)
        if n == 0:
            raise DomainError(ErrorCode.INVALID_INPUT, "PDF has no pages")
        if n > max_pages:
            raise ResourceExhaustedError(
                f"PDF has {n} pages; the limit is {max_pages} pages per job"
            )
        out_dir = Path(out_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        scale = dpi / 72.0
        outputs: list[Path] = []
        for i in range(n):
            page = doc[i]
            try:
                w = int(page.get_width() * scale)
                h = int(page.get_height() * scale)
                if w * h > MAX_PDF_PAGE_PIXELS:
                    raise ResourceExhaustedError(
                        f"PDF page {i + 1} renders to {w}x{h}; the limit is {MAX_PDF_PAGE_PIXELS} pixels"
                    )
                bitmap = page.render(scale=scale)
                pil = bitmap.to_pil()
                out = out_dir / f"{artifact_id}-p{i + 1:03d}.png"
                pil.save(out, format="PNG")
                outputs.append(out)
            finally:
                page.close()
        return outputs
    finally:
        doc.close()
