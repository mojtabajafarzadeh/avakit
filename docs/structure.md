# ساختار پوشه‌ها و مسئولیت ماژول‌ها

هدف این سند، درخت کامل پوشه‌های avakit و مسئولیت هر ماژول است. مسیرهای host بر اساس لایه‌بندی `docs/architecture.md` §3 هستند. این سند طراحی اولیه است؛ پیاده‌سازی واقعی در کارت‌های ۱ تا ۱۸ انجام شد و وضعیت هر کارت با خروجی واقعی در `docs/progress.md` ثبت شده است.

```
multi_text/
├── AGENTS.md
├── PLAN.md
├── README.md
├── LICENSE
├── LICENSE_NOTICES.md
├── run.sh                             # اجرای محلی: venv + uvicorn روی 127.0.0.1
├── Cargo.toml                         # Cargo workspace (crates + engines + tools)
├── Cargo.lock
├── .github/
│   └── workflows/
│       └── ci.yml
├── apps/
│   ├── web/                            # React + TypeScript + Tailwind (UI در مرورگر)
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── package-lock.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   ├── tailwind.config.js
│   │   ├── postcss.config.js
│   │   └── src/
│   │       ├── main.tsx
│   │       ├── App.tsx
│   │       ├── routes.tsx             # /stt /denoise /tts /ocr /pipelines /library /models /settings
│   │       ├── api/                   # wrapper تایپ‌شده روی REST و WebSocket (فقط presentation)
│   │       │   ├── client.ts          # fetch/WebSocket base روی همان origin
│   │       │   ├── engines.ts          # listEngines, getEngine, installEngine
│   │       │   ├── jobs.ts             # startJob, cancelJob, subscribeJobEvents (WebSocket)
│   │       │   ├── artifacts.ts        # listArtifacts, getArtifact, deleteArtifact, sendTo
│   │       │   ├── models.ts           # listModels, downloadModel, importModel
│   │       │   └── pipelines.ts        # listPipelines, runPipeline
│   │       ├── audio/
│   │       │   └── mic.ts            # getUserMedia روی localhost + ارسال PCM f32 با WebSocket
│   │       ├── components/            # کامپوننت‌های عمومی (بدون منطق هسته‌ای)
│   │       │   ├── EngineSelect.tsx    # انتخاب هسته
│   │       │   ├── ModelSelect.tsx     # انتخاب مدل
│   │       │   ├── ParamForm.tsx       # فرم ساخته‌شده از manifest.params
│   │       │   ├── JobProgress.tsx
│   │       │   ├── OutputViewer.tsx    # رندر خروجی بر اساس kind (text/audio/image/pdf)
│   │       │   ├── SendToMenu.tsx      # «ارسال به…» از Router
│   │       │   ├── LibraryPicker.tsx   # «دریافت از Library»
│   │       │   ├── Waveform.tsx
│   │       │   └── Sidebar.tsx
│   │       ├── pages/
│   │       │   ├── SttPage.tsx
│   │       │   ├── DenoisePage.tsx
│   │       │   ├── TtsPage.tsx
│   │       │   ├── OcrPage.tsx
│   │       │   ├── PipelinesPage.tsx
│   │       │   ├── LibraryPage.tsx
│   │       │   ├── ModelsPage.tsx
│   │       │   └── SettingsPage.tsx
│   │       ├── hooks/
│   │       ├── types/                 # DTOهای هم‌نام با Pydantic
│   │       ├── i18n/
│   │       ├── theme/
│   │       └── assets/fonts/Vazirmatn*
│   └── server/                        # Python host: FastAPI + WebSocket + SQLite
│       ├── pyproject.toml
│       ├── requirements.txt
│       ├── avakit/
│       │   ├── __init__.py
│       │   ├── main.py               # create_app()، سرو فایل‌های UI build، startup/shutdown
│       │   ├── config.py             # مسیرهای ~/.local/share/avakit، پورت 127.0.0.1:8765
│       │   ├── presentation/         # لایه presentation
│       │   │   ├── __init__.py
│       │   │   ├── routers/
│       │   │   │   ├── engines.py      # GET /api/engines, POST /api/engines/install
│       │   │   │   ├── jobs.py         # POST /api/jobs, POST /api/jobs/{id}/cancel, GET /api/jobs/{id}
│       │   │   │   ├── artifacts.py    # GET/POST/DELETE /api/artifacts, POST /api/artifacts/{id}/send-to
│       │   │   │   ├── models.py       # GET /api/models, POST /api/models/download, POST /api/models/import
│       │   │   │   ├── pipelines.py    # GET/POST /api/pipelines
│       │   │   │   ├── audio.py        # POST /api/audio/decode-info
│       │   │   │   └── settings.py
│       │   │   ├── websocket.py      # /ws جریان رویداد jobها و PCM زنده
│       │   │   ├── schemas.py        # DTOهای Pydantic (خروجی/ورودی REST)
│       │   │   └── errors.py         # نگاشت DomainError به HTTP error {code, message}
│       │   ├── application/          # لایه application (use caseها)
│       │   │   ├── __init__.py
│       │   │   ├── run_job.py
│       │   │   ├── cancel_job.py
│       │   │   ├── send_artifact_to.py
│       │   │   ├── run_pipeline.py
│       │   │   ├── install_engine.py
│       │   │   ├── install_model.py
│       │   │   ├── decode_audio.py
│       │   │   └── ports.py          # portها (Protocol/ABC) که infrastructure پیاده می‌کند: EngineRegistryPort, SupervisorPort, ArtifactStorePort, ModelManagerPort, AudioIoPort, PipelineStorePort, SettingsStorePort, ClockPort
│       │   ├── domain/               # لایه domain (خالص)
│       │   │   ├── __init__.py
│       │   │   ├── artifact.py        # Artifact, ArtifactKind { AUDIO, TEXT, IMAGE, PDF }
│       │   │   ├── engine.py          # EngineManifest, EngineDescriptor, EngineKind, ParamSchema, ModelSpec, ModelFile
│       │   │   ├── job.py             # Job, JobId, JobStatus, JobEvent
│       │   │   ├── pipeline.py        # Pipeline, PipelineStep, PipelinePreset
│       │   │   ├── result.py          # Transcript { text, segments }, OcrResult { text, lines }, etc.
│       │   │   └── error.py           # DomainError (کد + پیام)
│       │   └── infrastructure/       # لایه infrastructure
│       │       ├── __init__.py
│       │       ├── registry.py        # EngineRegistry: scan و parse engine.json، validate
│       │       ├── supervisor.py      # Supervisor: spawn (start_new_session)، hello، timeout، restart، shutdown، os.killpg
│       │       ├── protocol_client.py # framing Engine Protocol v1 روی stdio (asyncio tasks خواننده/نویسنده)
│       │       ├── job_queue.py       # JobQueue: صف، bounded queue، cancel، events
│       │       ├── router.py          # Router: ساخت مقصدها از accepts + آماده‌سازی ورودی (ffmpeg، pypdfium2)
│       │       ├── artifact_store.py   # ArtifactStore (SQLite + فایل)
│       │       ├── model_manager.py   # ModelManager: download resume، sha256، import، gz
│       │       ├── audio_io.py        # AudioIO: ffmpeg decode/resample به 16k/24k، رندر PDF 200 DPI با pypdfium2
│       │       ├── pipeline_runner.py
│       │       ├── pipeline_store.py
│       │       ├── settings_store.py
│       │       ├── db.py             # اتصال sqlite3 و migrations
│       │       └── paths.py          # مسیرهای ~/.local/share/avakit
│       └── tests/
│           ├── test_domain/
│           ├── test_application/
│           ├── test_infrastructure/
│           └── test_presentation/
├── crates/
│   ├── engine-protocol/              # typeها و framing مشترک host/هسته‌ها
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs                # PROTOCOL_VERSION, MAX_HEADER_BYTES=64K, MAX_PAYLOAD_BYTES=8M
│   │       ├── frame.rs              # read_frame/write_frame, FrameHeader, FrameError
│   │       ├── message.rs            # Message enum: Hello, Load, Ready, Start, AudioIn, AudioOut, TextIn, FileIn, End, Cancel, Partial, Result, Progress, Done, Cancelled, Error, Shutdown
│   │       ├── error.rs              # ErrorCode enum و نگاشت کد به متن
│   │       ├── manifest.rs           # EngineManifest (parse/validate engine.json) — منبع واحد
│   │       └── tests/
│   │           ├── roundtrip.rs
│   │           ├── malformed.rs
│   │           └── limits.rs
│   ├── engine-sdk/                   # حلقه اصلی مشترک sidecarها
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs                # ران کردن Engine trait با پروتکل، لاگ روی stderr
│   │       ├── engine.rs             # trait Engine { fn load(...), fn start(...), fn feed_audio(...), ... } + JobContext::is_cancelled()
│   │       ├── runtime.rs            # threadهای reader/writer/inference (bounded channels؛ reader/writer جدا؛ cancel_flag اتمیک)
│   │       └── logging.rs            # log فقط روی stderr
│   └── fa-text/                      # نرمال‌ساز فارسی برای TTS
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs
│           ├── digits.rs             # اعداد به کلمات
│           ├── jalali.rs             # تاریخ شمسی
│           ├── percent.rs
│           ├── currency.rs
│           ├── units.rs
│           ├── zwnj.rs               # نیم‌فاصله
│           └── tests/               # حداقل ۴۰ تست (کارت ۱۳)
├── engines/
│   ├── echo/                         # هسته نمونه برای تست protocol/conformance (هسته OCR باینا در ریپوی جدا avakit-engine-bina است)
│   │   ├── engine.json
│   │   ├── Cargo.toml
│   │   ├── src/main.rs
│   │   └── tests/echo_protocol.rs    # ۱۳ تست Engine Protocol v1 با spawn واقعی engine-echo (conformance 1..10 + start-before-load، EOF، invalid mode)
│   ├── tinyasr/
│   │   ├── engine.json
│   │   ├── Cargo.toml
│   │   ├── src/main.rs
│   │   └── vendor/tinyasr/           # کپی vendor/tinyasr از VoxaLocal commit 8d642644 (GPL-3.0-or-later)
│   │       ├── Cargo.toml
│   │       ├── LICENSE
│   │       └── src/*.rs
│   ├── pokka/
│   │   ├── engine.json
│   │   ├── Cargo.toml                # pokka-core = { git = "https://github.com/bgub/pokka", rev = "13eb32dabc2c258e466e2f7f9c36a4fe9d13f4f0" }
│   │   └── src/main.rs
│   └── dpdfnet/
│       ├── engine.json
│       ├── Cargo.toml                # sherpa-onnx = "2.0.4"
│       └── src/main.rs
├── tools/
│   ├── engine-conformance/          # تست‌کننده هر هسته
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── main.rs               # CLI: engine-conformance --engine <exe> --manifest <json>
│   │       ├── scenario_load.rs
│   │       ├── scenario_job.rs
│   │       ├── scenario_cancel.rs
│   │       ├── scenario_bad_input.rs
│   │       ├── scenario_shutdown.rs
│   │       ├── scenario_large_result_64kb.rs   # نتیجه > 64KB در payload
│   │       ├── scenario_large_result_8mb.rs    # نتیجه > 8MB با chunk
│   │       ├── scenario_cancel_streaming.rs     # cancel حین streaming
│   │       └── scenario_bidirectional_bulk.rs   # ارسال/دریافت هم‌زمان حجم زیاد
│   └── prepare-dpdfnet/             # اسکریپت Python فقط زمان build
│       ├── README.md
│       ├── requirements.txt
│       └── prepare_dpdfnet.py       # wrappers around `fast-dpdfnet optimize --mode t1 --model baseline`
├── docs/
│   ├── architecture.md
│   ├── structure.md
│   ├── protocol.md
│   ├── add-engine.md
│   ├── deps.lock.md
│   ├── progress.md
│   ├── spikes.md
│   └── decisions/
│       ├── 001-engine-protocol-framing-and-types.md
│       ├── 002-sidecar-process-isolation.md
│       ├── 003-tinyasr-vendored-version.md
│       ├── 004-artifact-storage.md
│       ├── 005-dpdfnet-pipeline.md
│       ├── 006-ocr-bina-rust.md
│       ├── 007-pokka-integration.md
│       ├── 008-resampling-rubato.md
│       ├── 009-model-gz-and-model-manager.md
│       ├── 010-manifest-driven-ui-and-bina-license.md
│       └── 011-local-web-app-linux-python-host.md
└── spikes/
    ├── stt/
    ├── tts/
    ├── denoise/
    └── ocr/
```

## مسئولیت ماژول‌ها

### Host پایتون (`apps/server/avakit`)
- **فهرست فعلی (تا کارت ۱۸):** `routers/engines.py`، `routers/jobs.py`، `routers/artifacts.py` (کتابخانه: list/get/chain/content/delete/send/targets)، `routers/models.py` (list/get/download/import/import-upload/import-zip/import-zip-upload)، `routers/uploads.py`، `routers/settings.py` (settings/system status/logs)، `routers/pipelines.py`، `routers/notices.py` (notices لایسنس‌ها)، `websocket.py` (`/ws` و `/ws/mic`)، `main.py` (middleware امنیتی Host/Origin/Token، سرو `apps/web/dist` با fallback SPA). `infrastructure/` شامل `registry.py`، `supervisor.py`، `protocol_client.py`، `audio_io.py`، `db.py`، `artifact_store.py`، `model_manager.py` است؛ `application/job_runner.py` شامل `AppState`، `EventHub`، `run_job_task`، `start_job`، `cancel_job`، `send_artifact_to_engine`، `resolve_model_dir`، `effective_params`.
- **`presentation/routers/*`**: فقط اعتبارسنجی ورودی JSON (Pydantic)، فراخوانی application، تبدیل خطا به `{code, message}`.
- **`presentation/websocket.py`**: ارسال رویدادهای `job://partial`, `job://progress`, `job://audio`, `job://result`, `job://done`, `job://cancelled`, `job://error`, `engine://status`, `model://progress`, `artifact://changed` و دریافت PCM میکروفون (`audio_in`) به صورت frame باینری/JSON.
- **`application/*`**: یک use case برای هر endpoint/GUI action. بدون وابستگی مستقیم به crate هسته‌ها یا کتابخانه‌های inference. ترتیب کارها: اعتبارسنجی → فراخوانی portها → ثبت رویداد.
- **`domain/*`**: typeهای داده و خطا. هیچ IO.
- **`infrastructure/*`**: پیاده‌سازی portها. `supervisor.py` تنها جایی است که پروسه هسته‌ها spawn می‌شود. `protocol_client.py` تنها جایی است که frame می‌خواند/می‌نویسد. `audio_io.py` تنها جایی است که `ffmpeg` و `pypdfium2` استفاده می‌شوند.

### UI (`apps/web`)
- فقط React + TypeScript + Tailwind؛ بدون منطق inference.
- `audio/mic.ts` ضبط با `getUserMedia` روی `localhost` (Secure Context) و ارسال PCM f32 با WebSocket.
- `components/ParamForm.tsx` فرم را از `manifest.params` می‌سازد (پارامترهای `advanced` در بخش بازشونده «تنظیمات بیشتر»)؛ `components/SendToMenu.tsx` از `Router` می‌گیرد.
- تم روشن/تاریک: `hooks/useTheme.ts` (ذخیره در `localStorage`، پیش‌فرض از `prefers-color-scheme`، دنبال‌کردن تغییر تم سیستم تا انتخاب دستی)، اسکریپت اعمال پیش از رندر در `index.html`، متغیرها و بازنویسی پالت در `index.css` و دکمهٔ تغییر تم در هدر `components/Layout.tsx`؛ تغییر تم با کلاس موقت `theme-transition` و ترنزیشن نرم رنگ‌ها انجام می‌شود.

### Crates مشترک
- **`engine-protocol`**: منبع واحد typeها و framing. هر دو host (از طریق Python) و sidecarها از این crate استفاده می‌کنند. host پایتون هم پیاده‌سازی framing معادل در `infrastructure/protocol_client.py` دارد که با تست roundtrip این crate تطبیق داده می‌شود.
- **`engine-sdk`**: پیاده‌سازی حلقه اصلی: خواندن `hello`، انتظار `load`/`start`/`audio_in`/`text_in`/`file_in`/`end`/`cancel`/`shutdown`، فراخوانی callbackهای `Engine` و نوشتن messageها. لاگ فقط روی stderr.
- **`fa-text`**: تبدیل متن فارسی به متن گفتاری (اعداد، تاریخ شمسی، درصد، واحد پول، نیم‌فاصله) قبل از ارسال به pokka.

### Engines (همه Rust sidecar)
- **`engines/echo`**: هسته نمونه که Protocol v1 را کامل پیاده می‌کند؛ برای تست و conformance. تست‌های integration پروتکل (`tests/echo_protocol.rs`) در همین پکیج هستند، چون Cargo باینری `engine-echo` را برای تست‌های integration پکیج خودش می‌سازد و مسیر را در `CARGO_BIN_EXE_engine-echo` می‌گذارد (روی target خالی هم `cargo test --workspace` کار می‌کند).
- **`engines/tinyasr`**: STT با tinyasr vendored؛ دو مدل `en-fa` و `shenava-rizeh-v1.6`.
- **`engines/pokka`**: TTS با `pokka-core` و `PokkaFrontend`؛ مدل‌های `pokka-mini-q8` (پیش‌فرض) و `pokka-q8`؛ voice cloning با `MimiEncoder` از فایل صوتی ۲۴kHz.
- **`engines/dpdfnet`**: Denoise با `sherpa-onnx` (`OnlineSpeechDenoiser` برای streaming و `OfflineSpeechDenoiser` برای فایل) و مدل بهینه‌شده fast-dpdfnet.
- **هسته OCR باینا**: در **ریپوی جدا** `avakit-engine-bina` نگهداری می‌شود (لایسنس CC BY-NC 4.0) و در این درخت نیست. پیاده‌سازی بر اساس `Reza2kn/Bina-0.4-Microscopy-Rust` (sha `126d4cc09035b60b204cdb08fa1e68588fa36b8e`) روی `ort = "=2.0.0-rc.15"` است؛ `accepts` فقط `image` (host پایتون PDF را با `pypdfium2` در ۲۰۰ DPI به تصویر رندر می‌کند)؛ خروجی `text` + `lines[]` (`box`, `text`, `confidence`, `detector`). در `~/.local/share/avakit/engines/bina/` نصب می‌شود و در UI هشدار غیرتجاری دارد.

### Tools
- **`tools/engine-conformance`**: تست‌های load، job، cancel، ورودی خراب، shutdown، نتیجه >64KB، نتیجه >8MB، cancel حین streaming و ارسال/دریافت هم‌زمان حجم زیاد را با spawn واقعی پروسه انجام می‌دهد. برای `engines/echo` همه باید سبز باشند.
- **`tools/prepare-dpdfnet`**: فقط زمان build؛ `fast-dpdfnet optimize --mode t1 --model <baseline.onnx>` را اجرا و خروجی را در مسیر assetها قرار می‌دهد. در runtime استفاده نمی‌شود.

### Docs
- `docs/protocol.md`: مشخصات Engine Protocol v1.
- `docs/add-engine.md`: مراحل افزودن هسته جدید.
- `docs/deps.lock.md`: نسخه‌ها، commitها و sha256ها.
- `docs/progress.md`: خروجی واقعی دستورهای تأیید برای هر کارت.
- `docs/decisions/NNN-*.md`: تصمیم‌های معماری.
