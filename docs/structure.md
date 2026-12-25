# ساختار پوشه‌ها و مسئولیت ماژول‌ها

هدف این سند، درخت کامل پوشه‌های avakit و مسئولیت هر ماژول است. مسیرهای host بر اساس لایه‌بندی `docs/architecture.md` §3 هستند. این سند فقط طراحی است؛ پوشه‌ها در کارت‌های بعدی ساخته می‌شوند.

```
multi_text/
├── AGENTS.md
├── PLAN.md
├── README.md
├── LICENSE
├── LICENSE_NOTICES.md
├── Cargo.toml                         # Cargo workspace (Rust)
├── Cargo.lock
├── .github/
│   └── workflows/
│       └── ci.yml
├── apps/
│   └── desktop/
│       ├── index.html
│       ├── package.json
│       ├── package-lock.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── tailwind.config.js
│       ├── postcss.config.js
│       ├── src/                        # React + TypeScript UI
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── routes.tsx             # /stt /denoise /tts /ocr /pipelines /library /models /settings
│       │   ├── api/                   # wrapper تایپ‌شده روی Tauri invoke/listen (فقط presentation)
│       │   │   ├── engines.ts          # listEngines, getEngine, installEngine
│       │   │   ├── jobs.ts             # startJob, cancelJob, onJobEvent
│       │   │   ├── artifacts.ts        # listArtifacts, getArtifact, deleteArtifact, sendTo
│       │   │   ├── models.ts           # listModels, downloadModel, importModel
│       │   │   └── pipelines.ts        # listPipelines, runPipeline
│       │   ├── components/            # کامپوننت‌های عمومی (بدون منطق هسته‌ای)
│       │   │   ├── EngineSelect.tsx    # انتخاب هسته
│       │   │   ├── ModelSelect.tsx     # انتخاب مدل
│       │   │   ├── ParamForm.tsx       # فرم ساخته‌شده از manifest.params
│       │   │   ├── JobProgress.tsx
│       │   │   ├── OutputViewer.tsx    # رندر خروجی بر اساس kind (text/audio/image/pdf)
│       │   │   ├── SendToMenu.tsx      # «ارسال به…» از Router
│       │   │   ├── LibraryPicker.tsx   # «دریافت از Library»
│       │   │   ├── Waveform.tsx
│       │   │   └── Sidebar.tsx
│       │   ├── pages/
│       │   │   ├── SttPage.tsx
│       │   │   ├── DenoisePage.tsx
│       │   │   ├── TtsPage.tsx
│       │   │   ├── OcrPage.tsx
│       │   │   ├── PipelinesPage.tsx
│       │   │   ├── LibraryPage.tsx
│       │   │   ├── ModelsPage.tsx
│       │   │   └── SettingsPage.tsx
│       │   ├── hooks/
│       │   ├── types/                 # DTOهای هم‌نام با Rust serde
│       │   ├── i18n/
│       │   ├── theme/
│       │   └── assets/fonts/Vazirmatn*
│       └── src-tauri/
│           ├── Cargo.toml
│           ├── build.rs
│           ├── tauri.conf.json
│           ├── capabilities/
│           ├── icons/
│           └── src/
│               ├── main.rs
│               ├── lib.rs              # setup Tauri، ثبت commandها و state
│               ├── presentation/       # لایه presentation
│               │   ├── mod.rs
│               │   ├── commands/
│               │   │   ├── engine_commands.rs     # list_engines, install_engine
│               │   │   ├── job_commands.rs        # run_job, cancel_job, job_status
│               │   │   ├── artifact_commands.rs   # list_artifacts, get_artifact, delete_artifact, send_artifact_to
│               │   │   ├── model_commands.rs      # list_models, download_model, cancel_download, import_model
│               │   │   ├── pipeline_commands.rs   # list_pipelines, run_pipeline
│               │   │   ├── audio_commands.rs      # list_input_devices, decode_file_info
│               │   │   ├── settings_commands.rs   # get_settings, set_settings
│               │   │   └── dictation_commands.rs  # start/stop quick dictation (کارت ۱۲)
│               │   └── events.rs      # نام eventها: engine://*, job://*, artifact://*, model://*
│               ├── application/        # لایه application (use caseها)
│               │   ├── mod.rs
│               │   ├── run_job.rs
│               │   ├── cancel_job.rs
│               │   ├── send_artifact_to.rs
│               │   ├── run_pipeline.rs
│               │   ├── install_engine.rs
│               │   ├── install_model.rs
│               │   ├── decode_audio.rs
│               │   └── ports.rs        # portها (traitها) که infrastructure پیاده می‌کند: EngineRegistryPort, SupervisorPort, ArtifactStorePort, ModelManagerPort, AudioIoPort, PipelineStorePort, SettingsStorePort, ClockPort
│               ├── domain/             # لایه domain (خالص)
│               │   ├── mod.rs
│               │   ├── artifact.rs      # Artifact, ArtifactKind { Audio, Text, Image, Pdf }
│               │   ├── engine.rs        # EngineManifest, EngineDescriptor, EngineKind, ParamSchema, ModelSpec, ModelFile
│               │   ├── job.rs           # Job, JobId, JobStatus, JobEvent
│               │   ├── pipeline.rs       # Pipeline, PipelineStep, PipelinePreset
│               │   ├── result.rs        # Transcript { text, segments }, OcrResult { text, lines }, etc.
│               │   └── error.rs         # DomainError (کد + پیام)
│               └── infrastructure/     # لایه infrastructure
│                   ├── mod.rs
│                   ├── registry.rs      # EngineRegistry: scan و parse engine.json، validate
│                   ├── supervisor.rs    # Supervisor: spawn، hello، timeout، restart، shutdown، Job Object
│                   ├── protocol_client.rs  # framing Engine Protocol v1 روی stdio
│                   ├── job_queue.rs     # JobQueue: صف، bounded channel، cancel، events
│                   ├── router.rs       # Router: ساخت مقصدها از accepts
│                   ├── artifact_store.rs # ArtifactStore (SQLite + فایل)
│                   ├── model_manager.rs # ModelManager: download resume، sha256، import، gz
│                   ├── audio_io.rs      # AudioIO: cpal ضبط/پخش، symphonia/opus decode، rubato resample
│                   ├── pipeline_runner.rs
│                   ├── pipeline_store.rs
│                   ├── settings_store.rs
│                   ├── db.rs           # اتصال SQLite و migrations
│                   └── paths.rs        # مسیرهای %APPDATA%\avakit
├── crates/
│   ├── engine-protocol/              # typeها و framing مشترک host/هسته‌ها
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs                # PROTOCOL_VERSION, MAX_HEADER_BYTES=64K, MAX_PAYLOAD_BYTES=8M
│   │       ├── frame.rs              # read_frame/write_frame, FrameHeader, FrameError
│   │       ├── message.rs            # Message enum: Hello, Load, Ready, Start, AudioIn, AudioOut, TextIn, FileIn, End, Cancel, Partial, Result, Progress, Done, Cancelled, Error, Shutdown
│   │       ├── error.rs              # ErrorCode enum و نگاشت کد به متن
│   │       ├── manifest.rs           # EngineManifest (parse/validate engine.json) — یا در domain host؛ منبع واحد اینجا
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
│   │       ├── logging.rs            # log فقط روی stderr
│   │       └── tests/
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
│           └── tests/               # حداقل ۴۰ تست (کارت ۱۴)
├── engines/
│   ├── echo/                         # هسته نمونه برای تست protocol/conformance (هسته OCR باینا در ریپوی جدا avakit-engine-bina است)
│   │   ├── engine.json
│   │   ├── Cargo.toml
│   │   └── src/main.rs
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
│       └── 008-resampling-rubato.md
└── spikes/
    ├── stt/
    ├── tts/
    ├── denoise/
    └── ocr/
```

## مسئولیت ماژول‌ها

### Host (`apps/desktop/src-tauri`)
- **`presentation/commands/*`**: فقط اعتبارسنجی ورودی JSON، فراخوانی application، تبدیل خطا به `{code, message}`.
- **`presentation/events.rs`**: نام ثابت eventها: `job://partial`, `job://progress`, `job://audio`, `job://result`, `job://done`, `job://error`, `engine://status`, `model://progress`, `artifact://changed`.
- **`application/*`**: یک use case برای هر command. بدون وابستگی مستقیم به crate هسته‌ها. ترتیب کارها: اعتبارسنجی → فراخوانی portها → ثبت رویداد.
- **`domain/*`**: typeهای داده و خطا. هیچ IO.
- **`infrastructure/*`**: پیاده‌سازی portها. `supervisor.rs` تنها جایی است که `std::process::Command` برای هسته‌ها اجرا می‌شود. `protocol_client.rs` تنها جایی است که frame می‌خواند/می‌نویسد. `audio_io.rs` تنها جایی است که `cpal`, `symphonia`, `opus`, `rubato` استفاده می‌شوند.

### Crates مشترک
- **`engine-protocol`**: منبع واحد typeها و framing. هر دو host و sidecarها از این crate استفاده می‌کنند.
- **`engine-sdk`**: پیاده‌سازی حلقه اصلی: خواندن `hello`، انتظار `load`/`start`/`audio_in`/`text_in`/`file_in`/`end`/`cancel`/`shutdown`، فراخوانی callbackهای `Engine` و نوشتن messageها. لاگ فقط روی stderr.
- **`fa-text`**: تبدیل متن فارسی به متن گفتاری (اعداد، تاریخ شمسی، درصد، واحد پول، نیم‌فاصله) قبل از ارسال به pokka.

### Engines
- **`engines/echo`**: هسته نمونه که Protocol v1 را کامل پیاده می‌کند؛ برای تست و conformance.
- **`engines/tinyasr`**: STT با tinyasr vendored؛ دو مدل `en-fa` و `shenava-rizeh-v1.6`.
- **`engines/pokka`**: TTS با `pokka-core` و `PokkaFrontend`؛ مدل‌های `pokka-mini-q8` (پیش‌فرض) و `pokka-q8`؛ voice cloning با `MimiEncoder` از فایل صوتی ۲۴kHz.
- **`engines/dpdfnet`**: Denoise با `sherpa-onnx` (`OnlineSpeechDenoiser` برای streaming و `OfflineSpeechDenoiser` برای فایل) و مدل بهینه‌شده fast-dpdfnet.
- **هسته OCR باینا**: در **ریپوی جدا** `avakit-engine-bina` نگهداری می‌شود (لایسنس CC BY-NC 4.0) و در این درخت نیست. پیاده‌سازی بر اساس `Reza2kn/Bina-0.4-Microscopy-Rust` (sha `126d4cc09035b60b204cdb08fa1e68588fa36b8e`) روی `ort = "=2.0.0-rc.15"` است؛ `accepts` فقط `image` (host PDF را با `pdfium-render` و `pdfium.dll` در ۲۰۰ DPI به تصویر رندر می‌کند)؛ خروجی `text` + `lines[]` (`box`, `text`, `confidence`, `detector`). در `%APPDATA%\avakit\engines\bina\` نصب می‌شود و در UI هشدار غیرتجاری دارد.

### Tools
- **`tools/engine-conformance`**: تست‌های load، job، cancel، ورودی خراب، shutdown را با spawn واقعی پروسه انجام می‌دهد. برای `engines/echo` همه باید سبز باشند.
- **`tools/prepare-dpdfnet`**: فقط زمان build؛ `fast-dpdfnet optimize --mode t1 --model <baseline.onnx>` را اجرا و خروجی را در مسیر assetها قرار می‌دهد. در runtime استفاده نمی‌شود.

### Docs
- `docs/protocol.md`: مشخصات Engine Protocol v1.
- `docs/add-engine.md`: مراحل افزودن هسته جدید.
- `docs/deps.lock.md`: نسخه‌ها، commitها و sha256ها.
- `docs/progress.md`: خروجی واقعی دستورهای تأیید برای هر کارت.
- `docs/decisions/NNN-*.md`: تصمیم‌های معماری.
