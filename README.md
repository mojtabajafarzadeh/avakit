# avakit

Local offline web app on Linux/WSL for Persian/English speech and text processing with four sections that exchange results:

| Section | Input | Output | Engines |
|---|---|---|---|
| STT | audio file, browser microphone | text + timings | `tinyasr` (`en-fa`, `shenava-rizeh-v1.6`) |
| TTS | text | audio | `pokka` (`pokka-mini-q8`) |
| Denoise | audio | cleaned audio | `dpdfnet` (DPDFNet via sherpa-onnx) |
| OCR | image, PDF | text + line boxes | `bina` (Bina 0.4 Microscopy Rust, CC BY-NC 4.0) |

Architecture: Python host (FastAPI + WebSocket + SQLite) in `apps/server/avakit/`, Rust sidecar engines
(`engines/*`, Engine Protocol v1, `docs/protocol.md`), React UI in the browser (`apps/web/`).
Full docs: `PLAN.md`, `AGENTS.md`, `docs/`.

## Requirements
- Linux/WSL Ubuntu 24.04 x86_64
- Rust 1.92+ (tested with 1.99.1)
- Python 3.12 (deps in `apps/server/requirements.txt`; `pypdfium2==5.16.0` for PDF rendering)
- Node 22+ (tested 24.19.0) for the UI
- `ffmpeg` and `ffprobe` for audio decode/resample

## Build (offline, no auto-download)

Archives must be provided outside the repo; build scripts copy from them and never download:

```bash
export SHERPA_ONNX_ARCHIVE_DIR=$HOME/avakit-data/build/sherpa-onnx   # contains sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2
export ORT_LIB_PATH=$HOME/avakit-data/build/ort/lib                 # contains libonnxruntime.a
cargo build --release --workspace
```

## Run
```bash
./run.sh
```
This starts the host on `http://127.0.0.1:8765` (override with `AVAKIT_HOST`/`AVAKIT_PORT`) using the project venv
`apps/server/.venv`, prints a per-session API token, and serves the API. Open the URL in a browser on
Windows (WSL2 forwards localhost). Data lives in `~/.local/share/avakit/` (`engines/`, `models/`, `artifacts/`,
`avakit.db`, `logs/`).

Engines are installed as folders `~/.local/share/avakit/engines/<id>/engine.json` + executable; see
`docs/add-engine.md`.

## Tests
```bash
cargo fmt --check
cargo clippy --workspace -- -D warnings
cargo test --workspace
apps/server/.venv/bin/python -m pytest -q      # or: python3 -m pytest
cd apps/web && npm run lint && npm run build
```

## License
GPL-3.0-or-later; see `LICENSE` and `LICENSE_NOTICES.md` (includes CC BY-NC 4.0 Bina OCR model pack).
