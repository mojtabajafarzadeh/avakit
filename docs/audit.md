# ممیزی پروژه Avakit

تاریخ ممیزی: 2026-12-25 (UTC+3:30). مبنای ممیزی: `AGENTS.md`، `PLAN.md`، `AVAKIT_REPAIR_MISSION.md` و مستندات `docs/`.
این سند فقط وضعیت واقعی مخزن و محیط را ثبت می‌کند؛ کدی در این سند تغییر داده نمی‌شود.

## ۱. خلاصه وضعیت پروژه

- پروژه در **ابتدای فاز صفر (design + spike)** است. تا این لحظه فقط `spikes/stt` و `spikes/tts` وجود دارند؛هنوز هیچ‌یک از کامپوننت‌های نرم‌افزار واقعی (`apps/server`، `apps/web`، `crates/engine-protocol`، `crates/engine-sdk`، `crates/fa-text`، `engines/*`، `tools/*`) ساخته نشده‌اند و هیچ تست خودکار (Rust یا Python یا JS) وجود ندارد.
- Card 1 (Spike STT و TTS) انجام شده و در commit `b2cf75b` ثبت شده است، به جز `docs/progress.md` که در working tree ساخته و stage شده ولی **commit نشده** است.
- ساختار مستندات (PLAN، AGENTS، docs/) کامل و مفصل است؛ هیچ فایل کد یا manifest دیگری وجود ندارد.
- ۴ مدل/بسته اصلی روی دیسک (خارج از ریپو در `~/avakit-data/models/`) آماده هستند: `en-fa.tzf`، `shenava-rizeh-v1.6.tzf`، `silero_vad.onnx`، `pokka-mini-q8`. مدل DPDFNet و وکب Bina در `/tmp/newdl/` و مدل‌های Bina در `~/AI/Bina-0.4-Microscopy/` موجودند.
- برای ساخت Card 2 تا Card 18 چند بسته/آرشیو باید دانلود یا نصب شوند که نیاز به تأیید مالک دارد (بخش «وابستگی‌های ناقص»).

## ۲. ساختار فعلی

### ۲.۱ ساختار Repository (`find . -maxdepth 4 -type f` خلاصه‌شده)

```
/home/amiram/multi_text
├── .git/
├── AGENTS.md
├── AVAKIT_REPAIR_MISSION.md        (untracked؛ سند مأموریت کاربر)
├── PLAN.md
├── multi_text.zip                  (untracked؛ آرشیو اسناد، از قبل توسط کاربر ساخته شده)
├── spikes/
│   ├── .gitignore                  (target/)
│   ├── stt/
│   │   ├── Cargo.toml, Cargo.lock
│   │   ├── src/main.rs             (183 خط)
│   │   ├── scripts/cer_wer.py      (85 خط)
│   │   ├── vendor/tinyasr/         (کپی کامل vendor VoxaLocal commit 8d642644، 18 فایل)
│   │   └── target/                 (ignored)
│   └── tts/
│       ├── Cargo.toml, Cargo.lock
│       ├── src/main.rs             (175 خط)
│       └── target/                 (ignored)
└── docs/
    ├── add-engine.md, architecture.md, deps.lock.md, progress.md (staged),
    │   protocol.md, spikes.md, structure.md
    └── decisions/001..011-*.md
```

- `docs.zip` در HEAD هست ولی در working tree حذف شده (` D docs.zip` در `git status`) — این تغییر قبل از شروع این ممیزی وجود داشته و توسط ما دست نخورده است.
- `AVAKIT_REPAIR_MISSION.md` و `multi_text.zip` untracked هستند.

### ۲.۲ زبان‌ها و ابزارها (وضعیت واقعی، اجرا شده)

| ابزار | نسخه (خروجی واقعی) |
|---|---|
| rustc | `rustc 1.99.1 (58cf8f9c3 2026-10-13)` |
| cargo | `cargo 1.99.1 (5f94df478 2026-08-27)` |
| rustup | `rustup 1.29.2 (d8c92c676 2026-10-21)` |
| Python | `Python 3.12.3` (`/usr/bin/python3`)؛ دستور `python` وجود ندارد |
| Node | `v24.19.0` (`/usr/local/bin/node`؛ `/usr/bin/node` نسخه 18.19.1 است) |
| npm | `11.17.0` |
| ffmpeg/ffprobe | `6.1.1-3ubuntu5` |
| gcc | `13.3.0` |
| cmake | `3.28.3` |
| pkg-config | `1.8.1` |
| sqlite3 | `3.45.1` |
| git | `2.43.0` |

بسته‌های Python نصب‌شده (مرتبط): `fastapi 0.138.1`، `uvicorn 0.49.0`، `websockets 16.0`، `starlette 1.3.1`، `pydantic 2.13.4`، `pydantic-settings 2.14.2`، `python-multipart 0.0.32`، `aiofiles 25.1.0`، `Jinja2 3.1.6`، `httpx 0.28.1`، `pytest 9.1.1`، `pytest-asyncio 1.4.0`، `numpy 2.5.3`، `scipy 1.18.1`، `soundfile 0.14.0`، `Pillow 12.1.1`، `av 18.1.0`، `onnxruntime 1.29.0`، `huggingface_hub 1.28.0`، `redis 8.0.1`، `fonttools 4.61.0`.
نصب **نیست**: `pypdfium2` (ولی در venv جدا `~/AI/Bina-0.4-Microscopy/venv` نسخه 5.16.0 موجود است)، `onnx`، `torch`، `onnxscript`، `fast-dpdfnet`، `aiosqlite`، `celery`.

### ۲.۳ Frontend / Host / Crateها / Engineها / مدل‌ها / داده
1. **Frontend**: وجود ندارد. `apps/web/` نیست؛ `package.json` در ریشه نیست.
2. **Host پایتون**: وجود ندارد. `apps/server/` نیست؛ هیچ فایل `.py` جز `spikes/stt/scripts/cer_wer.py` نیست.
3. **Crateهای Rust**: وجود ندارد. `Cargo.toml` ریشه نیست؛ `crates/` نیست. فقط `spikes/stt` و `spikes/tts` به عنوان crate مستقل (بدون workspace).
4. **Engineها**: وجود ندارد. `engines/` نیست؛ هیچ sidecar یا `engine.json` یا `engine-protocol`/`engine-sdk` نیست.
5. **مدل‌ها** (خارج از ریپو):
   - `~/avakit-data/models/tinyasr/en-fa.tzf` — 34,619,127 B، sha256 `35464d05b0f542c898a1194fb7d5abcb99f2743760abcf4dc48934e08a0583c8`
   - `~/avakit-data/models/tinyasr/shenava-rizeh-v1.6.tzf` — 34,619,127 B، sha256 `df181fd7664592c013d0b8346f41331be16c50ddc7ddea8c38bbc3abe9965fc1`
   - `~/avakit-data/models/tinyasr/silero_vad.onnx` — 2,327,524 B، sha256 `1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3` (gz: `cf8770c9376f65ffb8c6667bbca0edb993d9768902b3a0200b1041bcb16adaa4`)
   - `~/avakit-data/models/pokka-mini-q8/` — 14 فایل، 161,771,241 B، `model.safetensors` sha256 `a3f068aac433298ef35342c3772db2a533eccaa56708a12475f5cb92eabb4b38`
   - `/tmp/newdl/dpdfnet_baseline_sherpa.onnx` — 8,791,035 B، sha256 `debaf0e8893479fca91b8b4c1eae8db195aa8980ccc9012f5809fde2b738151a` (مدل DPDFNet baseline sherpa-onnx)
   - `/tmp/newdl/vocab.json` (20,007 B، `d4330d46…`) و `/tmp/newdl/vocab_bidi.json` (32,861 B، `a19b9213…`)
   - `~/AI/Bina-0.4-Microscopy/`: `reader.onnx` (32,591,463 B، `59033bc3…`)، `reader.int8.onnx` (8,912,732 B، `6f63a4f3…`)، `det_main.onnx` (2,858,861 B، `19834986…` — **نسخه پایتونی، نه نسخه Rust**)، `det_print.onnx` (2,858,861 B، `fe5aa44f…` — **نسخه پایتونی**)، `vocab.json` (`d4330d46…`). مدل‌های detector نسخه Rust هنوز روی دیسک نیستند.
   - `~/fast-dpdfnet/` (clone کاربر): کد fast-dpdfnet + `dpdfnet4.onnx` 11.2M + نمونه WAV/FLAC؛ venv آن `onnxruntime` دارد ولی `torch`/`onnx`/`onnxscript` ندارد.
6. **محل داده کاربر**: `~/.local/share/avakit/` هنوز ساخته نشده (host وجود ندارد).
7. **Build**: هر crate جدا با `cargo build --release` در `spikes/stt` و `spikes/tts`. Build آفلاین هر دو با کد فعلی کار می‌کند (`cargo build --release --offline` → exit 0).
8. **اجرا**: فقط باینری‌های spike: `spikes/stt/target/release/spike-stt` و `spikes/tts/target/release/spike-tts`. برنامه وب‌اپ (host + UI) وجود ندارد و اجرا نمی‌شود.
9. **ارتباط اجزا**: در عمل فقط spikeهای جدا؛ هیچ host/engine واقعی وجود ندارد.

### ۲.۴ وضعیت Git و Commitها

```
$ git log --oneline -5
b2cf75b card-01: STT and TTS spikes on Linux/WSL
5098051 docs: switch v1 to local web app on Linux/WSL with Python host
37448db docs: stage 1 architecture
$ git branch -a
* master
$ git status --short
 D docs.zip
A  docs/progress.md
?? AVAKIT_REPAIR_MISSION.md
?? multi_text.zip
```

- **Card 1 commit `b2cf75b`**: واقعی و معتبر است (`b2cf75b88fcd50a256ff06b82ee6829ea1ad446a`، 28 فایل: `docs/spikes.md`، `spikes/.gitignore`، `spikes/stt/*` شامل vendor، `spikes/tts/*`).
- **تناقض `docs/progress.md`**: در commit `b2cf75b` **نیست** (`git cat-file -e HEAD:docs/progress.md` → exit 128). فایل روی دیسک است و در index stage شده (`A  docs/progress.md`، sha blob `c7fc8ee0…`) ولی commit نشده. در گزارش قبلی یک بار «commit شد» و یک بار «commit نشد» گفته شد؛ واقعیت: stage شده و commit نشده.
- تغییرات قبلی کاربر (`D docs.zip`، `multi_text.zip`، `AVAKIT_REPAIR_MISSION.md`) دست‌نخورده‌اند.

## ۳. بخش‌های تکمیل‌شده

- **Card 1 — Spike STT و TTS** (commit `b2cf75b`، مستند در `docs/spikes.md`):
  - STT با `en-fa.tzf` و `shenava-rizeh-v1.6.tzf` روی `/home/amiram/avakit-test/stt-fa.wav` (79.43 s، 16 kHz مونو f32، 1,270,880 نمونه)، `langs=fa,en`، `beam=4`، `threads=4`، ۳ پروسه جدا:
    - `en-fa`: load median 185.49 ms، proc median 3449.40 ms، RTF 0.0434، پیک RSS 173,572 KB، CER 0.0198، WER 0.1047
    - `shenava`: load median 184.46 ms، proc median 3276.52 ms، RTF 0.0413، پیک RSS 176,852 KB، CER 0.0212، WER 0.0465
  - TTS با pokka-mini-q8 و `RAYON_NUM_THREADS=4` (۳ پروسه جدا برای هر جمله، خروجی یکسان بایت‌به‌بایت):
    - `tts-1-simple`: 318.17 ms proc، 3.68 s audio، RTF 0.0865، RSS 157,760 KB
    - `tts-2-number-date`: 488.64 ms proc، 6.08 s audio، RTF 0.0804، RSS 158,380 KB
    - `tts-3-english-word`: 287.37 ms proc، 3.52 s audio، RTF 0.0816، RSS 157,612 KB
  - WAVها در `~/avakit-out/tts-1-simple.wav`، `tts-2-number-date.wav`، `tts-3-english-word.wav` (از ویندوز: `\\wsl.localhost\Ubuntu-24.04\home\amiram\avakit-out\tts-1-simple.wav`).
  - ستون «تأیید شنیداری کاربر» هنوز تأیید مالک را در این جلسه ندارد؛ مأموریت فعلی می‌گوید کیفیت مدل‌های STT/TTS از نظر مالک تأییدشده است اما من نمی‌توانم شنیدن را خودم تأیید کنم.
- **مستندات فاز ۰/۱** (`PLAN.md`، `AGENTS.md`، `docs/*.md`، ۱۱ تصمیم معماری) کامل نوشته شده‌اند.
- **ابزارهای build**: spike-stt و spike-tts با `--offline` هم build می‌شوند (کش Cargo برای همه وابستگی‌هایشان موجود است).

## ۴. بخش‌های ناقص (پیاده‌سازی‌نشده)

بر اساس PLAN.md کارت‌های ۲ تا ۱۸ هیچ‌کدام ساخته نشده‌اند:

- **Card 2**: `spikes/denoise`، `spikes/ocr`، بخش Card 2 در `docs/spikes.md` و `docs/progress.md`.
- **Card 3**: monorepo skeleton (`Cargo.toml` ریشه، `.github/workflows/ci.yml`، `run.sh`، `README.md`، `LICENSE`، `LICENSE_NOTICES.md`).
- **Card 4**: `crates/engine-protocol`، `crates/engine-sdk`، `engines/echo`، `docs/protocol.md` پیاده‌سازی.
- **Card 5**: `apps/server/avakit/infrastructure/{registry,supervisor,protocol_client}.py`.
- **Card 6**: `tools/engine-conformance`.
- **Card 7**: `ArtifactStore` و `/library`.
- **Card 8**: `ModelManager` و `/models`.
- **Card 9**: `AudioIO` (ffmpeg + pypdfium2).
- **Card 10**: `engines/tinyasr`.
- **Card 11**: صفحه STT + میکروفون مرورگر.
- **Card 12**: `engines/dpdfnet` و `tools/prepare-dpdfnet`.
- **Card 13**: `engines/pokka` و `crates/fa-text`.
- **Card 14**: صفحه TTS.
- **Card 15**: هسته OCR و صفحه.
- **Card 16**: Router و Pipelines.
- **Card 17**: تنظیمات و پایداری.
- **Card 18**: اجرای محلی، مستندات و پذیرش.
- **تست**: هیچ تستی در کل ریپو وجود ندارد (`cargo test --release` در هر دو spike: `0 passed`).

## ۵. خطاهای قطعی

1. **`docs/progress.md` commit نشده** — `git cat-file -e HEAD:docs/progress.md` → exit 128. (خصوصی‌سازی: فایل stage شده و فقط commit لازم است.)
2. **دستورهای تأیید AGENTS.md در ریشه ریپو شکست می‌خورند** (بدون `Cargo.toml` ریشه، `package.json`، تست‌های پایتون):
   - `cargo fmt --check` → exit 1 (`error: could not find Cargo.toml in /home/amiram/multi_text or any parent directory`)
   - `cargo clippy --workspace -- -D warnings` → exit 101 (همان خطا)
   - `cargo test --workspace` → exit 101 (همان خطا)
   - `python3 -m pytest` → exit 5 (`collected 0 items`, `no tests ran`)
   - `npm run lint && npm run build` → exit 254 (`Could not read package.json: ... ENOENT`)
   این وضعیت طبیعی فاز صفر است ولی تا Card 3 (اسکلت monorepo) برطرف نمی‌شود و باید ثبت شود.
3. **بیانات متناقض در `docs/deps.lock.md` درباره `silero_vad.onnx.gz`**:
   - `docs/deps.lock.md` خط 25-26 (commit `b2cf75b`): فایل `models/silero_vad.onnx.gz` با حجم 1,936,861 بایت و sha256 `4f4fd094…` و توضیح «پس از gunzip 2,204,103 بایت sha256 `f6f4407b…`».
   - این فایل **با tinyasr vendored سازگار نیست**: `spikes/stt/vendor/tinyasr/src/vad.rs:57-58` نام تنسورهای `If_0_then_branch__Inline_0__<name>` را می‌جوید و فایل بالا (خروجی spox با نام‌های `16k/...`) خطای `silero_vad.onnx: weights not found (Silero VAD v5 expected)` می‌دهد (در اجرای واقعی هم مشاهده شد: `Models::load failed` با exit 1).
   - فایل سازگار: `src-tauri/models/silero_vad.onnx.gz` با حجم 1,945,092 بایت، sha256 gz `cf8770c9376f65ffb8c6667bbca0edb993d9768902b3a0200b1041bcb16adaa4`، پس از gunzip 2,327,524 بایت، sha256 `1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3` (همان upstream `dkaraush/tinyasr@42d8e11`). `docs/spikes.md` خط 39-42 این موضوع را درست ثبت کرده ولی `docs/deps.lock.md` خط 25-26 هنوز مقادیر فایل ناسازگار را دارد.
   - همچنین در `~ /VoxaLocal` (نسخه کاربر، commit `e7a7268b`) هر دو مسیر `models/` و `src-tauri/models/` فایل سازگار `cf8770c9…` را دارند.
4. **مغایرت `docs/architecture.md` خط 247**: مدل مشترک silero را با 2,204,103 بایت و sha256 `f6f4407b…` گزارش می‌کند که همان فایل ناسازگار است؛ مقدار صحیح 2,327,524 بایت و `1a153a22…` است.
5. **مدل‌های OCR در `~/AI/Bina-0.4-Microscopy/` نسخه پایتونی هستند**: `det_main.onnx` و `det_print.onnx` با هش `19834986995b…` و `fe5aa44fa6…` (هر دو 2,858,861 B) با مدل‌های رسمی ریپوی Rust (`7e7c1655…` 2,850,005 B و `1dc6aea3…` 2,849,985 B) متفاوتند (این مغایرت در `docs/architecture.md` خط 287 هم ثبت شده). `vocab_bidi.json` روی دیسک نیست (فقط `/tmp/newdl/vocab_bidi.json`).

## ۶. مشکلات احتمالی

- **`fast-dpdfnet` و `dpdfnet4.onnx` در `~/fast-dpdfnet/`**: `~/fast-dpdfnet/dpdfnet4.onnx` (11.2 MB) با مدل baseline sherpa-onnx (`debaf0e8…`) متفاوت است؛ منبع/هش آن نامشخص است و نباید بدون بررسی جایگزین baseline شود. `run.py` آن به ماژول `dpdfnet` (Python) وابسته است که در venv موجود نیست.
- **نبود `pypdfium2` در سیستم**: در venv جدا (`~/AI/Bina-0.4-Microscopy/venv`) موجود است؛ برای host در آینده باید نصب شود (`pip install pypdfium2`).
- **پکیج `redis` 8.0.1** در محیط سیستم نصب است ولی هیچ‌جای پروژه استفاده نمی‌شود؛ `aiosqlite` نصب نیست (host از `sqlite3` stdlib استفاده خواهد کرد).
- **`python` (بدون 3) وجود ندارد**؛ اسکریپت‌ها باید `python3` را صدا بزنند.
- **`spikes/stt/vendor/tinyasr`**: clippy یک هشدار `dead_code` برای فیلد `code0` می‌دهد (`model.rs:1253`) که از کد upstream است و خطا نیست؛ در `cargo clippy --release -- -D warnings` خود spike، exit 0 بود.
- **مستندات `docs/structure.md`** پوشه‌ها و فایل‌هایی را نشان می‌دهد که هنوز وجود ندارند؛ این‌ها فقط طراحی هستند (سطر 3 سند هم همین را می‌گوید).

## ۷. مغایرت کد با مستندات

| مورد | مستندات | واقعیت |
|---|---|---|
| `docs/progress.md` | AGENTS: «پایان هر کارت خروجی واقعی را در `docs/progress.md` بنویس» | فایل ساخته و stage شده، commit نشده |
| `silero_vad.onnx` در `docs/deps.lock.md:25-26` و `docs/architecture.md:247` | 1,936,861 B / `4f4fd094…` → 2,204,103 B / `f6f4407b…` | فایل سازگار tinyasr: gz 1,945,092 B / `cf8770c9…` → 2,327,524 B / `1a153a22…` |
| `docs/architecture.md:247` | «silero_vad.onnx مشترک … f6f4407b…» | اشتباه؛ باید `1a153a22…` باشد |
| `PLAN.md` Card 2 / `~/.local/share/avakit/` / apps/ / engines/ | طراحی شده در `docs/structure.md` و PLAN | هنوز ساخته نشده (فاز صفر) |
| `docs/deps.lock.md` بسته‌های پایتون | فهرست «نصب‌شده» در §۵٫۳ | با `pip list` واقعی مطابقت دارد؛ موارد نصب‌نشده هم صریح ذکر شده‌اند |

## ۸. وابستگی‌های ناقص (نیاز به تأیید مالک قبل از دانلود/نصب)

این‌ها برای Card 2 به بعد لازم‌اند و در سیستم **موجود نیستند**:

| نام | نسخه | منبع رسمی | حجم تقریبی | SHA-256 | دلیل نیاز | مسیر پیشنهادی |
|---|---|---|---|---:|---|---|
| آرشیو `sherpa-onnx` static libs (linux-x64) | v2.0.4 | `https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2` | 25,417,761 B | `26b2dcc7d07885bf3d0662c656bd6f8bdd24f83dad024fead68b1571aba052ed` | build `sherpa-onnx` 2.0.4 برای Denoise (DPDFNet)؛ crate هنوز در کش نیست | `~/avakit-data/build/sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2` و `SHERPA_ONNX_ARCHIVE_DIR` |
| آرشیو ONNX Runtime (ort-sys) | `ort`/`ort-sys` 2.0.0-rc.15 | `https://cdn.pyke.io/0/pyke:ort-rs/ms@1.31.0/x86_64-unknown-linux-gnu.tar.lzma2` | 10,744,417 B | `02aac0d3b4927026292088986d7a377c657c88761b1c068be217a67b35447678` | `ort` برای Bina OCR (Card 2) و همه crateهای آینده؛ `ort`/`ort-sys` در کش Cargo نیستند | `~/avakit-data/build/ort/` با `ORT_LIB_PATH` (شامل `libonnxruntime.a`) |
| crate `sherpa-onnx 2.0.4` و `sherpa-onnx-sys 2.0.4` (+ وابستگی‌هایشان) | 2.0.4 | crates.io (mirror فعلی) | چند صد KB + deps | — | Denoise | کش Cargo |
| crate `ort 2.0.0-rc.15` و `ort-sys 2.0.0-rc.15` (+ وابستگی‌ها) | `=2.0.0-rc.15` | crates.io | ~100 KB + deps | — | OCR | کش Cargo |
| `pypdf2` → `pypdfium2` | 5.16.0 | PyPI (wheel manylinux x86_64) | 4,119,012 B | `0e3db86fab2a61f32fee081bad893fd7935bf2ff48f1dadd4d38d53d27058e75` | رندر PDF در host (Card 2 و Card 9) | `pip install pypdfium2` |
| مدل OCR `det_main.onnx` (نسخه Rust) | — | `https://huggingface.co/Reza2kn/Bina-0.4-Microscopy-Rust/resolve/126d4cc09035b60b204cdb08fa1e68588fa36b8e/models/det_main.onnx` | 2,850,005 B | `7e7c165543674861b21d38fe69705ad4ca651cdc068cf28ca1fbf8a93cade48b` | OCR | `~/avakit-data/models/bina/` |
| مدل OCR `det_print.onnx` (نسخه Rust) | — | همان + `/det_print.onnx` | 2,849,985 B | `1dc6aea3a33db941c0cb991d9820dc81cdbd3e8807aa9ef5a4b9b60d207bd8ff` | OCR | همان |
| مدل OCR `reader.onnx` (یا `reader.int8.onnx`) | — | همان + `/reader.onnx` | 32,591,463 B (`59033bc3…`) یا 8,912,732 B (`6f63a4f3…`) | — | OCR | همان |
| مدل OCR `vocab.json` | — | همان + `/vocab.json` | 20,007 B | `d4330d46b65dca6f328fa6191bf02240c819ad83d9216bd9c78c13de895048dc` | OCR | موجود در `~/AI/Bina-0.4-Microscopy/vocab.json` و `/tmp/newdl/vocab.json` |
| مدل OCR `vocab_bidi.json` | — | همان + `/vocab_bidi.json` | 32,861 B | `a19b9213e7f2831a865182b6c18c9b44522882dc5ad9ba29ba4989c92b6ce8bb` | OCR | موجود در `/tmp/newdl/vocab_bidi.json` |
| `onnx`، `onnxscript`، `torch` | — | PyPI | بزرگ (torch چند صد MB) | — | فقط برای `fast-dpdfnet optimize` (t1) — طبق مأموریت فعلاً لازم نیست (Card 12) | — |

**آفلاین بدون دانلود (فقط با فایل‌های موجود)**:
- پروتکل، SDK، host، ArtifactStore و غیره با crateهای کش‌شده (`serde`, `serde_json`, `thiserror`, `anyhow`, `tempfile`, …) و بسته‌های Python نصب‌شده قابل ساخت‌اند.
- OCR: `image 0.25.10`، `anyhow 1.0.104`، `serde_json 1.0.154/1.0.157` در کش هست، ولی `ort 2.0.0-rc.15` (crate و `libonnxruntime.a`) در کش نیست → build Bina بدون دانلود ort ممکن نیست.
- Denoise: `sherpa-onnx 2.0.4` crate و آرشیو باینری native آن در کش نیست → build Denoise بدون دانلود ممکن نیست.
- مدل DPDFNet baseline sherpa-onnx در `/tmp/newdl/dpdfnet_baseline_sherpa.onnx` موجود است.
- `pypdfium2` در venv `~/AI/Bina-0.4-Microscopy/venv` موجود است (فقط برای تست موقت؛ در محیط اصلی نصب نیست).

## ۹. مشکلات Build

- ریشه ریپو `Cargo.toml` ندارد → دستورهای `cargo *` در ریشه شکست می‌خورند (بخش ۵ بند ۲).
- `spikes/stt` و `spikes/tts` جدا build می‌شوند و هر دو با `cargo build --release` و `--offline` موفق‌اند (exit 0). `cargo fmt --check` و `cargo clippy --release -- -D warnings` برای هر دو exit 0.
- `spikes/tts` به crate گیته `pokka-core` وابسته است که در `~/.cargo/git/checkouts/pokka-4df9ffeaa1d492eb/13eb32d/` کش شده است.
- هیچ `package.json` یا `pytest.ini`/`pyproject.toml` وجود ندارد → دستورهای تأیید npm و pytest شکست می‌خورند (عادی در فاز صفر).

## ۱۰. مشکلات Runtime

- هیچ برنامه قابل اجرایی (host/UI/engine) وجود ندارد؛ فقط باینری‌های spike.
- مدل `silero_vad.onnx` ناسازگار با tinyasr اگر از `models/silero_vad.onnx.gz` استفاده شود، هنگام `Models::load` با `silero_vad.onnx: weights not found (Silero VAD v5 expected)` خطا می‌دهد.
- هیچ تست Integration/Runtime وجود ندارد (0 تست).

## ۱۱. ریسک‌های امنیتی

چون هیچ کد host/API/UI وجود ندارد، سطح حمله واقعی فعلاً صفر است؛ موارد زیر برای آینده باید در پیاده‌سازی رعایت شوند (طبق مأموریت بخش ۶ و `docs/protocol.md`):

- **API محلی (Card 5 به بعد)**: bind فقط روی `127.0.0.1`، بررسی `Host` header و `Origin`، محافظت در برابر DNS rebinding، token/session برای درخواست‌های حساس، کنترل دسترسی WebSocket و اعتبارسنجی همه ورودی‌ها.
- **مسیر فایل‌ها**: جلوگیری از path traversal در `path` پیام `file_in` و مسیر Artifactها؛ محدود کردن به `~/.local/share/avakit/`؛ نام فایل امن؛ مدیریت فایل‌های موقت.
- **اجرای Engine**: مسیر `exec` فقط نسبی به پوشه همان هسته؛ بررسی مجوز اجرا؛ عدم ارسال متغیرهای محیطی حساس؛ محدودیت منابع (RLIMIT/process group)؛ `os.killpg` برای جلوگیری از پروسه‌های یتیم.
- **سقف‌های پروتکل**: `MAX_HEADER_BYTES = 65,536` و `MAX_PAYLOAD_BYTES = 8,388,608` باید در host و engine-protocol اعمال شوند و از دور زدن آن‌ها جلوگیری شود (`docs/protocol.md` §۲، §۳٫۳، §۷).
- **صوت/PDF/تصویر ورودی بزرگ**: محدودیت حجم، تعداد صفحه، RAM، timeout و cancel واقعی.
- **مدل‌ها**: بررسی SHA-256 در manifest؛ هیچ دانلود خودکار.

## ۱۲. پیشنهاد اصلاحات (به ترتیب اولویت)

### P0 (بحرانی برای ادامه توسعه/صحت)
1. **commit کردن `docs/progress.md`** (از قبل stage شده) به عنوان بخشی از تکمیل Card 1 — بدون دانلود.
2. **اصلاح `docs/deps.lock.md` (خط 25-26) و `docs/architecture.md` (خط 247)** با اطلاعات فایل سازگار `silero_vad.onnx.gz` (`cf8770c9…` / `1a153a22…` / 2,327,524 B پس از gunzip / 1,945,092 B gz) — بدون دانلود. (بدون تغییر در کد زیرا کد engine هنوز وجود ندارد.)
3. **ساخت `crates/engine-protocol` و `crates/engine-sdk` (Card 4)** چون همه engineها و host به آن‌ها وابسته‌اند و با crateهای کش‌شده قابل ساخت است — بدون دانلود. (باید طبق PLAN و `docs/protocol.md` انجام شود.)
4. **ساخت اسکلت ریشه (Card 3)**: `Cargo.toml` workspace، `apps/server/...`، `.github/workflows/ci.yml` تا دستورهای تأیید AGENTS.md از ریشه کار کنند — بدون دانلود (فقط crateهای کش‌شده).

### P1 (مهم برای معماری/پایداری)
5. **`engines/echo` + `tools/engine-conformance`** (Card 4/6) برای اثبات پروتکل و conformance (بدون دانلود).
6. **Host Python: Registry، Supervisor، ProtocolClient** (Card 5، بدون دانلود).
7. **Card 2 (Denoise و OCR)** — نیازمند دانلودهایی که در بخش ۸ فهرست شده‌اند (sherpa-onnx archive، ort archive، crates، pypdfium2، مدل‌های detector Rust باینا). پس از تأیید مالک اجرا شود.
8. **یکپارچه‌سازی VAD سازگار (`src-tauri/models/silero_vad.onnx.gz`) در manifest/ModelManager** — بدون دانلود (فایل روی دیسک است).

### P2 (کیفیت محصول)
9. **ArtifactStore/Library، ModelManager، AudioIO، `fa-text`، `engines/tinyasr`، `engines/pokka`، UI** (Cardهای 7-18).
10. **هم‌راستا کردن `docs/structure.md` با وضعیت واقعی** هنگام ساخت هر بخش.
11. **تست‌های unit/integration/protocol طبق بخش ۱۰ مأموریت** برای هر بخش.
12. **به‌روزرسانی `docs/progress.md` پس از هر کارت**.

## ۱۳. نتیجه ممیزی

- وضعیت واقعی: **پروژه در ابتدای پیاده‌سازی است؛ Card 1 انجام شده (به جز commit `docs/progress.md`) و Cardهای 2 تا 18 باقی‌اند.** مستندات معماری کامل است.
- اصلاحات مستقل و کم‌ریسک که بدون دانلود/نصب قابل انجام‌اند: commit کردن `docs/progress.md`، اصلاح مغایرت‌های `docs/deps.lock.md` و `docs/architecture.md` درباره VAD، و شروع پیاده‌سازی اسکلت monorepo/engine-protocol/engine-sdk/echo/host (Card 3-6) با crateهای موجود در کش.
- Card 2 (Denoise و OCR) تا تأیید دانلودهای فهرست‌شده در بخش ۸ قابل تکمیل نیست.
