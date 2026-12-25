"""AudioIO tests: ffmpeg decode/resample and pypdfium2 PDF rendering."""
import asyncio
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

from avakit.domain.errors import DomainError, ErrorCode
from avakit.infrastructure.audio_io import (
    PDF_RENDER_DPI,
    decode_audio_to_f32,
    ffmpeg_available,
    pdf_page_count,
    render_pdf_pages,
)

TEST_WAV = Path("/home/amiram/avakit-test/stt-fa.wav")
TEST_PDF = Path("/home/amiram/avakit-data/test-inputs/ocr-test-2page.pdf")

pytestmark = pytest.mark.skipif(not ffmpeg_available(), reason="ffmpeg not installed")


def test_ffmpeg_available():
    assert ffmpeg_available()


def test_decode_wav_to_16k_returns_samples():
    samples = asyncio.run(decode_audio_to_f32(TEST_WAV, 16000))
    assert len(samples) == 1_270_880  # 79.43 s * 16000
    assert all(-1.5 <= s <= 1.5 for s in samples[:1000])
    assert any(abs(s) > 1e-4 for s in samples[:1000])


def test_decode_resamples_to_24k():
    samples = asyncio.run(decode_audio_to_f32(TEST_WAV, 24000))
    # 79.43 * 24000 = 1,906,320 samples
    assert abs(len(samples) - 1_906_320) <= 2


@pytest.mark.parametrize("codec", ["mp3", "ogg", "flac", "m4a"])
def test_decode_other_formats(tmp_path, codec):
    out = tmp_path / f"clip.{codec}"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(TEST_WAV), "-t", "2", str(out)],
        check=True,
    )
    samples = asyncio.run(decode_audio_to_f32(out, 16000))
    assert 31_000 <= len(samples) <= 33_000  # ~2 s


def test_decode_missing_file():
    with pytest.raises(DomainError) as ei:
        asyncio.run(decode_audio_to_f32(Path("/nonexistent.wav"), 16000))
    assert ei.value.code == ErrorCode.INVALID_INPUT


def test_decode_empty_file(tmp_path):
    p = tmp_path / "empty.wav"
    p.write_bytes(b"")
    with pytest.raises(DomainError) as ei:
        asyncio.run(decode_audio_to_f32(p, 16000))
    assert ei.value.code == ErrorCode.INVALID_INPUT


def test_decode_corrupt_file(tmp_path):
    p = tmp_path / "bad.wav"
    p.write_bytes(b"not audio at all")
    with pytest.raises(DomainError) as ei:
        asyncio.run(decode_audio_to_f32(p, 16000))
    assert ei.value.code == ErrorCode.INVALID_INPUT


def test_decode_enforces_max_seconds(tmp_path):
    from avakit.domain.errors import ResourceExhaustedError

    with pytest.raises(ResourceExhaustedError):
        asyncio.run(decode_audio_to_f32(TEST_WAV, 16000, max_seconds=2.0))


def test_decode_invalid_rate():
    with pytest.raises(DomainError) as ei:
        asyncio.run(decode_audio_to_f32(TEST_WAV, 0))
    assert ei.value.code == ErrorCode.INVALID_REQUEST


def test_pdf_page_count():
    pytest.importorskip("pypdfium2")
    assert pdf_page_count(TEST_PDF) == 2


def test_pdf_page_count_corrupt(tmp_path):
    pytest.importorskip("pypdfium2")
    p = tmp_path / "corrupt.pdf"
    p.write_bytes(b"%PDF-1.4 garbage")
    with pytest.raises(DomainError) as ei:
        pdf_page_count(p)
    assert ei.value.code == ErrorCode.INVALID_INPUT


def test_render_pdf_pages_200dpi(tmp_path):
    pytest.importorskip("pypdfium2")
    outs = render_pdf_pages(TEST_PDF, tmp_path, "art-1")
    assert [p.name for p in outs] == ["art-1-p001.png", "art-1-p002.png"]
    from PIL import Image

    for p in outs:
        im = Image.open(p)
        # A4 at 200 DPI is 1654 x 2339
        assert im.size == (1654, 2339), im.size
        assert p.stat().st_size > 10_000


def test_render_pdf_max_pages(tmp_path):
    pytest.importorskip("pypdfium2")
    from avakit.domain.errors import ResourceExhaustedError

    with pytest.raises(ResourceExhaustedError):
        render_pdf_pages(TEST_PDF, tmp_path, "art-1", max_pages=1)


def test_render_pdf_missing(tmp_path):
    pytest.importorskip("pypdfium2")
    with pytest.raises(DomainError) as ei:
        render_pdf_pages(tmp_path / "missing.pdf", tmp_path, "x")
    assert ei.value.code == ErrorCode.INVALID_INPUT


def test_pdf_render_dpi_constant():
    assert PDF_RENDER_DPI == 200


# ---------------------------------------------------------------- streaming helpers
def test_wav_pcm16_chunks_clips_and_packs_little_endian():
    from avakit.infrastructure.audio_io import wav_pcm16_chunks

    chunks = wav_pcm16_chunks([0.0, 1.0, -1.0, 2.0, -3.0, 0.5], 16000)
    assert len(chunks) == 1
    raw = chunks[0]
    assert len(raw) == 6 * 2
    values = struct.unpack("<6h", raw)
    assert values[0] == 0
    assert values[1] == 32767
    assert values[2] == -32768
    assert values[3] == 32767  # clipped above 1.0
    assert values[4] == -32768  # clipped below -1.0
    assert values[5] == int(round(0.5 * 32767))


def test_wav_header_is_valid_44_byte_pcm16_header():
    from avakit.infrastructure.audio_io import wav_header

    h = wav_header(24000)
    assert len(h) == 44
    assert h[0:4] == b"RIFF" and h[8:12] == b"WAVE"
    assert h[12:16] == b"fmt " and h[36:40] == b"data"
    fmt, channels, rate, byte_rate, block_align, bits = struct.unpack("<HHIIHH", h[20:36])
    assert (fmt, channels, rate, byte_rate, block_align, bits) == (1, 1, 24000, 48000, 2, 16)


def test_encode_f32_to_wav_roundtrip():
    from avakit.infrastructure.audio_io import encode_f32_to_wav

    wav = encode_f32_to_wav([0.0, 0.5, -0.5, 1.0], 16000)
    assert wav[0:4] == b"RIFF" and wav[8:12] == b"WAVE"
    assert struct.unpack("<I", wav[40:44])[0] == 4 * 2
    import io
    import wave

    with wave.open(io.BytesIO(wav), "rb") as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()) == (1, 2, 16000, 4)
        frames = struct.unpack("<4h", w.readframes(4))
    assert frames[0] == 0 and frames[3] == 32767
