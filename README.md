# avakit

Local offline web app on Linux/WSL for Persian/English speech and text processing with six sections that change results:

| Section | Input | Output | Engines |
|---|---|---|---|
| STT | audio file, browser microphone, system/tab audio | text + timings | `tinyasr` (`en-fa`, `shenava-rizeh-v1.6`) |
| TTS | text | audio | `pokka` (`pokka-mini-q8`) |
| Denoise | audio, live microphone/system audio | cleaned audio | `dpdfnet` (DPDFNet via sherpa-onnx) |
| OCR | image, PDF | text + line boxes | `bina` (Bina 0.4 Microscopy Rust, CC BY-NC 4.0) |
| Summarize | text | summary | `llm-api` (OpenAI-compatible API/local server), `llama` (built-in llama.cpp, GGUF `qwen2.5-1.5b-instruct-q4-k-m`) |
| Translate | text | translated text | `tinytranslate` (`fa-de-en` default package + downloadable language packs) |

This repository holds the **React UI** (`apps/web/`) and a thin **app shell** (`apps/server/avakit_app/`) that
adds the web-UI serving and the license notices route on top of the core host API.

The core — Engine Protocol v1, the Rust sidecar engines, the Rust crates (`engine-protocol`, `engine-sdk`,
`fa-text`), the conformance tools and the Python host API package `avakit` (FastAPI + WebSocket + SQLite) —
lives in its own repository: **[mojtabajafarzadeh/avakit-core](https://github.com/mojtabajafarzadeh/avakit-core)**.
This repo consumes it as a separate checkout, either beside this repo (`../avakit-core`) or inside it (`core/`);
`run.sh`, `install-engines.sh` and CI look in both places. The app is tested/pinned against avakit-core commit
`40e4651` → `8cdd155` (see `.github/workflows/ci.yml`). Any other interface (a Windows
app, a CLI, …) can use the same core/API; see `avakit-core/README.md` and `avakit-core/docs/integration.md`.

Full project docs: `PLAN.md`, `AGENTS.md`, `docs/`.

## Requirements
- Linux/WSL Ubuntu 24.04 x86_64
- Rust 1.92+ (tested with 1.99.1) — for building the engines from avakit-core
- `cmake`, a C++ compiler and `clang`/`libclang-dev` for `engine-llama` (compiles the bundled llama.cpp)
- Python 3.12 (core deps in `<avakit-core>/python/requirements.txt`, including `pypdfium2==5.16.0` and `Pillow`)
- Node 22+ (tested 24.19.0) for the UI
- `ffmpeg` for audio decode/resample (the host does not call `ffprobe`)

## Clone

```bash
git clone https://github.com/mojtabajafarzadeh/avakit-core.git
git clone https://github.com/mojtabajafarzadeh/avakit.git
# (or, inside an existing avakit clone, place it at ./core instead:
#  git clone https://github.com/mojtabajafarzadeh/avakit-core.git core)
```

## Build the UI

```bash
cd apps/web
npm install
npm run build     # outputs apps/web/dist, served by the app shell
```

## Build engines (offline, no auto-download)

Engine sources and the Cargo workspace are in avakit-core. Native archives must be provided outside the repo;
build scripts copy from them and never download:

```bash
export SHERPA_ONNX_ARCHIVE_DIR=$HOME/avakit-data/build/sherpa-onnx   # contains sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2
export ORT_LIB_PATH=$HOME/avakit-data/build/ort/lib                 # contains libonnxruntime.a
(cd ../avakit-core && cargo build --release --workspace)            # or (cd core && ...) if cloned inside
```

## Install the engines

The host only runs engines that live in `~/.local/share/avakit/engines/<id>/` (`engine.json` +
the built executable). After exporting the archive variables above, build and copy them with:

```bash
./install-engines.sh              # tinyasr pokka dpdfnet bina llm-api llama tinytranslate
# or: bash install-engines.sh     # if the executable bit was lost (e.g. after copying files)
# or a subset: ./install-engines.sh tinyasr
```

This is a thin wrapper around `<avakit-core>/install-engines.sh`, which builds only the requested workspace
packages (`engine-<id>`) and installs `engine.json` + the binary into `$AVAKIT_DATA_DIR/avakit/engines` (or
`$XDG_DATA_HOME/avakit/engines`, default `~/.local/share/avakit/engines`), the same data directory the host uses.

The optional reference engine `echo` works the same way (`./install-engines.sh echo`); use it only for protocol
tests. Engines are discovered at startup and with the «اسکن مجدد» button (`POST /api/engines/scan`) without
restarting the host.

After updating avakit-core, `./run.sh` automatically builds and installs engines that are missing from the data
dir (when at least one engine is already installed; a failed build only warns) and refreshes the installed engine
`engine.json` manifests from `avakit-core` so new manifest fields (such as `api_model`) are available without a
rebuild; the `/models` page rescans the engines directory on load. You can also run `./install-engines.sh llm-api llama`
manually and restart or click «اسکن مجدد هسته‌ها». Until the summarization engine (`llama`) is installed, the «فایل مدل
(GGUF)» tab shows a notice and the «بخش و هسته» selector only lists the engines present in
`~/.local/share/avakit/engines/`.

## Run
```bash
./run.sh
```

This finds avakit-core at `../avakit-core` or `core/`, creates `apps/server/.venv` on first use, installs
`avakit-core` (`pip install -e <avakit-core>/python`) and the app shell (`pip install -e apps/server`), starts
the app on `http://127.0.0.1:8765` (override with `AVAKIT_HOST`/`AVAKIT_PORT`), prints a per-session API token,
and serves the API and the built UI. Open the URL in a browser on Windows (WSL2 forwards localhost). Data lives
in `~/.local/share/avakit/` (`engines/`, `models/`, `artifacts/`, `uploads/`, `tmp/`, `avakit.db`, `logs/`).

The first page asks for the token printed by `run.sh` (or open `http://localhost:8765/#token=<token>`). The token is
kept per browser tab (sessionStorage). Every `/api/*` call except `/api/health` requires it; the static UI does not.

Engines are installed as folders `~/.local/share/avakit/engines/<id>/engine.json` + executable and are discovered with
`POST /api/engines/scan` (the «اسکن مجدد» button) without rebuilding or restarting the host; see
`<avakit-core>/docs/add-engine.md`.

### Live microphone and system/tab audio

In the live modes of `/stt` and `/denoise` you can choose the audio source:

- **میکروفون من** (default): browser microphone only, as before.
- **صدای سیستم / تب ویدیوکال**: share a browser tab (for example a video-call tab) or screen with
  **Share audio / اشتراک صدا** enabled; the other participants' audio is captured instead of the microphone.
- **میکروفون + صدای سیستم (ترکیبی)**: both streams are mixed to mono (50/50) and sent to the engine; headphones
  are recommended so speaker audio does not re-enter through the microphone.

Capture stays entirely in the browser (`getDisplayMedia` / `getUserMedia`) and is sent as the same mono PCM over
`/ws/mic`; no core or server setting changes. System audio requires a desktop browser that offers screen/tab audio
capture (Chrome/Edge desktop on `localhost`); audio from native apps that the OS/browser does not expose cannot be
captured. Stopping the browser's share bar ends the live job and saves the output up to that point. On `/denoise`,
«پخش زندهٔ خروجی تمیز» defaults to on for the microphone and off for system/mixed sources so the call audio is not
heard twice. The selected source is remembered in `localStorage`.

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

For local GGUF models (for example a summarization model for the `llama` engine), use the «فایل مدل (GGUF)» tab
in the «افزودن مدل» card: pick the `.gguf` file from the browser or enter its path on the server, choose the engine
(`llama`) and install. No zip is needed; the file is copied into the host's models folder as a custom model, shown
under that section and selectable in the model picker (for example on `/summarize`). Model files up to 8 GB are
accepted, independent of the `max_upload_bytes` setting (which caps job-input uploads).

For a model available through an API (for example an Ollama or cloud model for the `llm-api` summarization engine),
use the «از API» tab: choose the engine and fill the API fields declared by its manifest (`base_url`, `model_name`,
optional `api_key`), and leave the model id empty to derive it from the model name. The model is stored as a custom
model (`source: "api"`) with its connection settings, shown in the list with the «تعریف‌شده با API» badge, and
selectable in the model picker like any other model; the API key is masked as `***` in responses and job artifacts.
When that model is selected, its stored `base_url`/`model_name`/`api_key` override the engine defaults, and those
fields are hidden from the section page's parameter form because they belong to the model.

Models on the `/models` page are grouped by section (speech-to-text, text-to-speech, denoise, OCR,
summarization, translation). The `tinytranslate` card has a collapsible, searchable language-pack list:
the default `fa-de-en` package is one click, and each of the other 79 languages is an add-on with its own
download/remove button and progress/status. Usage-type groups, filters, badges and non-commercial warnings were removed from the UI to
keep it uncluttered; the license notices remain on the «لایسنس‌ها» (`/notices`) page and each model card still
shows its license field.

The `/summarize` page works with either summarization engine: `llm-api` calls an OpenAI-compatible endpoint
configured in its settings or in a model defined on `/models` (the «از API» tab; local server such as
Ollama/llama.cpp server or a cloud API; that is the only network traffic besides model downloads and happens only
when a job runs), and `llama` runs a downloaded GGUF model locally with llama.cpp. The `/translate` page translates
text locally with `tinytranslate`: choose source/target languages (shown with readable names and a swap button),
edit any engine parameter, or pick a text artifact from the Library; output appears live, is editable, and can be
copied/downloaded as TXT/JSON or sent to another section. If a selected language pack is not installed yet, the page
links to `/models` to download it. On every section page the
parameter form has a «ذخیره به‌عنوان پیش‌فرض» button: saved per-engine defaults (initial/system prompt, API key,
model name, generation settings, ...) are stored in the host database and apply to form runs and pipeline steps
without explicit params. Values marked `secret` (API key) are masked as `***` in job responses and artifact
metadata.

CPU requirement: x86_64 with AVX2. On a CPU without AVX2 each engine exits with code 78 and a readable message
(`CPU does not support AVX2...`) that is shown as the job error; `AVAKIT_ALLOW_NO_AVX2=1` lets it try anyway.

Notices for all bundled/external components (including PDFium/pypdfium2 licenses) are shown in the app on the
`/notices` page; the app table comes from `LICENSE_NOTICES.md` here and the core table from
`<avakit-core>/LICENSE_NOTICES.md`.

## Tests
```bash
CORE=../avakit-core   # or core/ if avakit-core is cloned inside this repo
(cd "$CORE" && cargo fmt --check)
(cd "$CORE" && cargo clippy --workspace -- -D warnings)
(cd "$CORE" && cargo test --workspace)
(cd "$CORE/python" && python3 -m pytest -q)      # core tests
pip install -e "$CORE/python" -e apps/server     # needed once for the app tests
python3 -m pytest -q                             # app tests (notices, static UI)
cd apps/web && npm run lint && npm run build
```

## License
GPL-3.0-or-later; see `LICENSE` and `LICENSE_NOTICES.md` (the core component notices, including the CC BY-NC 4.0
Bina OCR model pack, are in `<avakit-core>/LICENSE_NOTICES.md`).
