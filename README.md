# avakit

Local offline web app on Linux/WSL for Persian/English speech and text processing with four sections that change results:

| Section | Input | Output | Engines |
|---|---|---|---|
| STT | audio file, browser microphone | text + timings | `tinyasr` (`en-fa`, `shenava-rizeh-v1.6`) |
| TTS | text | audio | `pokka` (`pokka-mini-q8`) |
| Denoise | audio | cleaned audio | `dpdfnet` (DPDFNet via sherpa-onnx) |
| OCR | image, PDF | text + line boxes | `bina` (Bina 0.4 Microscopy Rust, CC BY-NC 4.0) |

This repository holds the **React UI** (`apps/web/`) and a thin **app shell** (`apps/server/avakit_app/`) that
adds the web-UI serving and the license notices route on top of the core host API.

The core — Engine Protocol v1, the Rust sidecar engines, the Rust crates (`engine-protocol`, `engine-sdk`,
`fa-text`), the conformance tools and the Python host API package `avakit` (FastAPI + WebSocket + SQLite) —
lives in its own repository: **[mojtabajafarzadeh/avakit-core](https://github.com/mojtabajafarzadeh/avakit-core)**.
It is consumed here as the git submodule at **`core/`** so other interfaces (a Windows app, a CLI, …) can use
the same core/API. See `core/README.md` and `core/docs/integration.md`.

Full project docs: `PLAN.md`, `AGENTS.md`, `docs/`.

## Requirements
- Linux/WSL Ubuntu 24.04 x86_64
- Rust 1.92+ (tested with 1.99.1) — for building the engines from `core/`
- Python 3.12 (core deps in `core/python/requirements.txt`, including `pypdfium2==5.16.0` and `Pillow`)
- Node 22+ (tested 24.19.0) for the UI
- `ffmpeg` for audio decode/resample (the host does not call `ffprobe`)

## Clone

```bash
git clone --recurse-submodules https://github.com/mojtabajafarzadeh/avakit.git
# or, in an existing clone:
git submodule update --init --recursive
```

`core/` is pinned to a commit of `avakit-core` (see `.gitmodules` and `git submodule status`).

## Build the UI

```bash
cd apps/web
npm install
npm run build     # outputs apps/web/dist, served by the app shell
```

## Build engines (offline, no auto-download)

Engine sources and the Cargo workspace are in `core/`. Native archives must be provided outside the repo;
build scripts copy from them and never download:

```bash
export SHERPA_ONNX_ARCHIVE_DIR=$HOME/avakit-data/build/sherpa-onnx   # contains sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2
export ORT_LIB_PATH=$HOME/avakit-data/build/ort/lib                 # contains libonnxruntime.a
(cd core && cargo build --release --workspace)
```

## Install the engines

The host only runs engines that live in `~/.local/share/avakit/engines/<id>/` (`engine.json` +
the built executable). After exporting the archive variables above, build and copy them with:

```bash
./install-engines.sh              # tinyasr pokka dpdfnet bina
# or: bash install-engines.sh     # if the executable bit was lost (e.g. after copying files)
# or a subset: ./install-engines.sh tinyasr
```

This is a thin wrapper around `core/install-engines.sh`, which builds only the requested workspace packages
(`engine-<id>`) and installs `engine.json` + the binary into `$AVAKIT_DATA_DIR/avakit/engines` (or
`$XDG_DATA_HOME/avakit/engines`, default `~/.local/share/avakit/engines`), the same data directory the host uses.

The optional reference engine `echo` works the same way (`./install-engines.sh echo`); use it only for protocol
tests. Engines are discovered at startup and with the «اسکن مجدد» button (`POST /api/engines/scan`) without
restarting the host.

## Run
```bash
./run.sh
```

This creates `apps/server/.venv` on first use, installs `avakit-core` from `core/python` and the app shell from
`apps/server`, starts the app on `http://127.0.0.1:8765` (override with `AVAKIT_HOST`/`AVAKIT_PORT`), prints a
per-session API token, and serves the API and the built UI. Open the URL in a browser on Windows (WSL2 forwards
localhost). Data lives in `~/.local/share/avakit/` (`engines/`, `models/`, `artifacts/`, `uploads/`, `tmp/`,
`avakit.db`, `logs/`).

The first page asks for the token printed by `run.sh` (or open `http://localhost:8765/#token=<token>`). The token is
kept per browser tab (sessionStorage). Every `/api/*` call except `/api/health` requires it; the static UI does not.

Engines are installed as folders `~/.local/share/avakit/engines/<id>/engine.json` + executable and are discovered with
`POST /api/engines/scan` (the «اسکن مجدد» button) without rebuilding or restarting the host; see `core/docs/add-engine.md`.

Models are installed on the `/models` page. The simplest way is the «افزودن مدل» card at the top:

- **Hugging Face link**: paste e.g. `https://huggingface.co/<owner>/<repo>/tree/<rev>/<folder>` (repo root or a
  `/tree/<rev>/<folder>` link), press «بررسی», pick the engine and a new model id, then «دانلود و نصب». The host pins
  the files to the resolved commit, downloads with resume, and verifies each file (sha256 for LFS files, git blob sha1
  for the small ones). The installed model is registered in the host database and is immediately usable everywhere
  (engine/model picker, «ارسال به…», pipelines). Public repos only; nothing is downloaded automatically. The official
  `pokka-q8` (~497 MB) is already declared in the `pokka` manifest, so it needs no link: install it with one click.
- **Zip file**: upload a zip of the model folder (files at the archive root or under one top-level folder, e.g.
  `pokka-q8/config.json`). An optional `model.json` at the model root may carry
  `{"id","name","engine","license"}`. Every file's sha256 is recorded at extraction.

Models declared in an engine manifest (for example `pokka-mini-q8` and `pokka-q8` of the `pokka` engine) additionally
have a one-click «دانلود مدل» button with resumable, SHA-256 verified downloads from their pinned URLs. Per-file
manual import and the manifest-bound zip pack remain available under each model card's details. Models installed
from a Hugging Face link or a zip can be removed again with «حذف مدل».

Models on the `/models` page are grouped by section (speech-to-text, text-to-speech, denoise, OCR). Usage-type
groups, filters, badges and non-commercial warnings were removed from the UI to keep it uncluttered; the license
notices remain on the «لایسنس‌ها» (`/notices`) page and each model card still shows its license field.

CPU requirement: x86_64 with AVX2. On a CPU without AVX2 each engine exits with code 78 and a readable message
(`CPU does not support AVX2...`) that is shown as the job error; `AVAKIT_ALLOW_NO_AVX2=1` lets it try anyway.

Notices for all bundled/external components (including PDFium/pypdfium2 licenses) are shown in the app on the
`/notices` page; the app table comes from `LICENSE_NOTICES.md` here and the core table from `core/LICENSE_NOTICES.md`.

## Tests
```bash
(cd core && cargo fmt --check)
(cd core && cargo clippy --workspace -- -D warnings)
(cd core && cargo test --workspace)
(cd core/python && python3 -m pytest -q)      # core tests
python3 -m pytest -q                          # app tests (notices, static UI)
cd apps/web && npm run lint && npm run build
```

## License
GPL-3.0-or-later; see `LICENSE` and `LICENSE_NOTICES.md` (the core component notices, including the CC BY-NC 4.0
Bina OCR model pack, are in `core/LICENSE_NOTICES.md`).
