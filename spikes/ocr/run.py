#!/usr/bin/env python3
"""Card 2 OCR spike: run the release `engine-bina` sidecar on an image or a PDF.

For PDF input, pages are rendered at 200 DPI with pypdfium2 (host rule, docs/architecture.md
§6.3) and each page is sent as a separate job. Prints one JSON line with timings and text.

Usage:
  spikes/ocr/run.py --input page.png --model-dir ~/avakit-data/models/bina/microscopy \
      --out-dir out [--threads 4] [--reader reader.onnx]
"""
import argparse
import asyncio
import json
import os
import sys
import tempfile
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "apps/server"))

from avakit.domain.engine import EngineDescriptor, EngineManifest  # noqa: E402
from avakit.infrastructure.audio_io import render_pdf_pages  # noqa: E402
from avakit.infrastructure.supervisor import Supervisor  # noqa: E402


async def run(args) -> dict:
    eng_dir = Path(args.engine_dir)
    manifest = EngineManifest.from_dict(json.loads((eng_dir / "engine.json").read_text("utf-8")))
    desc = EngineDescriptor(manifest=manifest, engine_dir=eng_dir)
    sup = Supervisor(log_dir=Path(tempfile.gettempdir()) / "avakit-ocr-spike-logs", load_timeout=180)

    t0 = time.monotonic()
    ep = await sup.load(
        desc,
        "microscopy",
        args.model_dir,
        {"threads": args.threads, "reader": args.reader},
    )
    load_ms = (time.monotonic() - t0) * 1000.0

    inp = Path(args.input)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp_pages = None
    if inp.suffix.lower() == ".pdf":
        tmp_pages = Path(tempfile.mkdtemp(prefix="avakit-ocr-pages-"))
        page_files = await asyncio.to_thread(render_pdf_pages, inp, tmp_pages, "page")
    else:
        page_files = [inp]

    pages_out = []
    t1 = time.monotonic()
    for n, p in enumerate(page_files, 1):
        res = await sup.run_job(
            ep, f"spike-ocr-{os.getpid()}-p{n}", {}, [{"type": "file", "path": str(p), "mime": "image/png"}]
        )
        pages_out.append(
            {
                "page": n,
                "status": res["status"],
                "error_code": res["error_code"],
                "text": (res.get("result") or {}).get("text", ""),
                "lines": (res.get("result") or {}).get("lines", []),
                "meta": (res.get("result") or {}).get("meta", {}),
            }
        )
    proc_ms = (time.monotonic() - t1) * 1000.0
    await sup.shutdown("bina")
    if tmp_pages is not None:
        import shutil

        shutil.rmtree(tmp_pages, ignore_errors=True)

    full_text = "\n\n".join(p["text"] for p in pages_out)
    (out_dir / (inp.stem + ".txt")).write_text(full_text + "\n", encoding="utf-8")
    (out_dir / (inp.stem + ".json")).write_text(
        json.dumps(pages_out, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return {
        "engine": "bina",
        "input": str(inp),
        "input_kind": "pdf" if inp.suffix.lower() == ".pdf" else "image",
        "pages": len(pages_out),
        "statuses": [p["status"] for p in pages_out],
        "error_codes": [p["error_code"] for p in pages_out],
        "line_counts": [len(p["lines"]) for p in pages_out],
        "load_ms": round(load_ms, 2),
        "proc_ms": round(proc_ms, 2),
        "out_txt": str(out_dir / (inp.stem + ".txt")),
        "out_json": str(out_dir / (inp.stem + ".json")),
        "text_preview": full_text[:400],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--model-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--reader", default="reader.onnx")
    ap.add_argument("--engine-dir", default=str(REPO / "engines" / "bina"))
    args = ap.parse_args()
    result = asyncio.run(run(args))
    print(json.dumps(result, ensure_ascii=False))
    return 0 if all(s == "done" for s in result["statuses"]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
