#!/usr/bin/env python3
"""Card 2 Denoise spike: run the release `engine-dpdfnet` sidecar on an audio file.

Measures load time and processing time separately (RTF = processing time / audio duration),
writes a 16-bit PCM WAV output, and prints one machine-readable line per run.

Usage:
  spikes/denoise/run.py --input noisy.wav --model-dir ~/avakit-data/models/dpdfnet \
      --out denoised.wav [--threads 4] [--engine-dir <dir with engine.json+engine-dpdfnet>]
"""
import argparse
import asyncio
import json
import math
import os
import struct
import sys
import tempfile
import time
import wave
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "apps/server"))

from avakit.domain.engine import EngineDescriptor, EngineManifest  # noqa: E402
from avakit.infrastructure.audio_io import decode_audio_to_f32  # noqa: E402
from avakit.infrastructure.supervisor import Supervisor  # noqa: E402


def write_wav(path: Path, samples: list[float], rate: int) -> None:
    w = wave.open(str(path), "wb")
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(rate)
    frames = bytearray()
    for x in samples:
        v = int(round(max(-1.0, min(1.0, x)) * 32767))
        frames += struct.pack("<h", max(-32768, min(32767, v)))
    w.writeframes(bytes(frames))
    w.close()


def rms_db(samples: list[float]) -> float:
    if not samples:
        return float("-inf")
    return 10.0 * math.log10(max(1e-12, sum(x * x for x in samples) / len(samples)))


async def run_once(eng_dir: Path, model_dir: str, samples: list[float], rate: int, threads: int):
    manifest = EngineManifest.from_dict(json.loads((eng_dir / "engine.json").read_text("utf-8")))
    desc = EngineDescriptor(manifest=manifest, engine_dir=eng_dir)
    sup = Supervisor(log_dir=Path(tempfile.gettempdir()) / "avakit-denoise-spike-logs", load_timeout=60)
    t0 = time.monotonic()
    ep = await sup.load(desc, "baseline", model_dir, {"threads": threads})
    load_ms = (time.monotonic() - t0) * 1000.0
    chunks: list[tuple[list[float], int]] = []
    t1 = time.monotonic()
    res = await sup.run_job(
        ep,
        f"spike-denoise-{os.getpid()}",
        {},
        [{"type": "audio", "samples": samples, "rate": rate, "channels": 1}],
        on_audio_out=lambda s, r: chunks.append((s, r)),
    )
    proc_ms = (time.monotonic() - t1) * 1000.0
    await sup.shutdown("dpdfnet")
    out = [x for s, _ in chunks for x in s]
    out_rate = chunks[0][1] if chunks else rate
    return res, out, out_rate, load_ms, proc_ms


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--model-dir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--engine-dir", default=str(REPO / "engines" / "dpdfnet"))
    args = ap.parse_args()

    samples = asyncio.run(decode_audio_to_f32(Path(args.input), 16000))
    duration_s = len(samples) / 16000.0
    res, out, out_rate, load_ms, proc_ms = asyncio.run(
        run_once(Path(args.engine_dir), args.model_dir, samples, 16000, args.threads)
    )
    write_wav(Path(args.out), out, out_rate)
    rtf = proc_ms / (duration_s * 1000.0)
    print(
        json.dumps(
            {
                "engine": "dpdfnet",
                "status": res["status"],
                "error_code": res["error_code"],
                "input_samples": len(samples),
                "output_samples": len(out),
                "input_rate": 16000,
                "output_rate": out_rate,
                "duration_s": round(duration_s, 4),
                "load_ms": round(load_ms, 2),
                "proc_ms": round(proc_ms, 2),
                "rtf": round(rtf, 4),
                "rms_in_db": round(rms_db(samples), 2),
                "rms_out_db": round(rms_db(out), 2),
                "out": args.out,
            }
        )
    )
    return 0 if res["status"] == "done" else 1


if __name__ == "__main__":
    raise SystemExit(main())
