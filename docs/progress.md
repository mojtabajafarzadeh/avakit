# Progress log

## Card 1: Spike STT و TTS روی Linux/WSL

Commit: `b2cf75b` — `card-01: STT and TTS spikes on Linux/WSL`

### دستورهای تأیید و خروجی واقعی

محیط: Ubuntu 24.04.4 LTS روی WSL2 (x86_64)، 16 CPU منطقی، 23 GiB RAM، cargo/rustc 1.99.1، ffmpeg 6.1.1.
ریپو هنوز workspace ریشه‌ای (`Cargo.toml`)، بسته‌های Python (`pytest.ini`/`pyproject.toml`) و فرانت (`package.json`) ندارد؛ دستورهای تأیید روی crateهای `spikes/stt` و `spikes/tts` اجرا شدند.

`spikes/stt`:
```
$ cd /home/amiram/multi_text/spikes/stt
$ cargo fmt --check
exit=0
$ cargo clippy --release -- -D warnings
warning: field `code0` is never read
    --> vendor/tinyasr/src/model.rs:1253:9
...
warning: `tinyasr` (lib) generated 1 warning
    Finished `release` profile [optimized] target(s) in 0.04s
exit=0
```
هشدار `code0` از کد خود vendorشده tinyasr است (تغییری در آن داده نشد).

`spikes/tts`:
```
$ cd /home/amiram/multi_text/spikes/tts
$ cargo fmt --check
exit=0
$ cargo clippy --release -- -D warnings
    Finished `release` profile [optimized] target(s) in 0.08s
exit=0
```

`cargo test --workspace`، `python3 -m pytest` و `npm run lint && npm run build` هنوز فایل ریشه‌ای ندارند (در کارت‌های بعدی اضافه می‌شوند).

### اندازه‌گیری‌های کلیدی (میانه ۳ پروسه جدا، build release)

STT با `--langs fa,en --beam 4 --threads 4` روی صوت 16 kHz مونو f32 (1,270,880 نمونه، 79.43 s):

| مدل | load_ms | proc_ms | RTF | پیک RSS | CER | WER |
|---|---:|---:|---:|---:|---:|---:|
| `en-fa.tzf` | 185.49 | 3449.40 | 0.0434 | 173,572 KB | 0.0198 | 0.1047 |
| `shenava-rizeh-v1.6.tzf` | 184.46 | 3276.52 | 0.0413 | 176,852 KB | 0.0212 | 0.0465 |

TTS با pokka-mini-q8 و `RAYON_NUM_THREADS=4`:

| جمله | load_ms | proc_ms | audio_s | RTF | پیک RSS | خروجی |
|---|---:|---:|---:|---:|---:|---|
| ساده | 109.11 | 318.17 | 3.68 | 0.0865 | 157,760 KB | `~/avakit-out/tts-1-simple.wav` |
| عدد و تاریخ | 99.66 | 488.64 | 6.08 | 0.0804 | 158,380 KB | `~/avakit-out/tts-2-number-date.wav` |
| کلمه انگلیسی | 101.69 | 287.37 | 3.52 | 0.0816 | 157,612 KB | `~/avakit-out/tts-3-english-word.wav` |

جزئیات کامل (لاگ خام همه اجراها، رونویسی خام، قواعد نرمال‌سازی و خروجی اسکریپت CER/WER، هش فایل مدل‌ها) در `docs/spikes.md`.

### نتیجه وضعیت
- تعریف انجام‌شدن کارت 1: هر دو مدل STT صوت فارسی را متن کردند (exit 0)؛ pokka mini سه جمله فارسی ساخت؛ RTF و RAM ثبت شد.
- در انتظار: تأیید شنیداری کیفیت فارسی TTS توسط کاربر.
- کارت 2 هنوز شروع نشده است.

---

## مأموریت تعمیر — مرحله ممیزی و اصلاحات مستقل (بدون دانلود)

تاریخ: 2026-12-25. مرجع: `AVAKIT_REPAIR_MISSION.md`.

### Commits این مرحله
- `f2c980c` — `card-01: add progress log, audit report, and VAD doc fixes` (فایل `docs/audit.md`، commit شدن `docs/progress.md`، اصلاح VAD در `docs/deps.lock.md` و `docs/architecture.md`).
- `8a05472` — `card-04: implement engine-protocol, engine-sdk and reference engine-echo`.
- `e327b5b` — `card-05: add Python host core (protocol client, registry, supervisor, FastAPI API)`.
- `a58fe27` — `card-13a: add crates/fa-text Persian normalizer (...)`.
- `9770375` — `card-10,13: add tinyasr STT engine and pokka TTS engine`.

### Card 4 — engine-protocol، engine-sdk، engine-echo (Completed برای بخش بدون دانلود)
فایل‌ها: `Cargo.toml` (workspace), `crates/engine-protocol/{Cargo.toml,src/{lib,frame,message,error,manifest}.rs,tests/{roundtrip,malformed,limits,manifest_tests}.rs}`, `crates/engine-sdk/{Cargo.toml,src/{lib,channel,engine,runtime,logging}.rs,tests/echo_protocol.rs}`, `engines/echo/{Cargo.toml,engine.json,src/main.rs}`.
وابستگی‌ها: `serde 1.0.230`, `serde_json 1.0.157`, `thiserror 2.0.21` (همه از کش Cargo موجود؛ بدون دانلود خارج از cache).
تست‌ها:
- `cargo test --offline -p engine-protocol`: roundtrip 4/4، malformed 7/7، limits 7/7 (شامل >64KB در payload)، manifest 4/4 — exit 0.
- `cargo test --offline -p engine-sdk`: unit 5/5 (channel bounded/backpressure/timeout/disconnect) + integration 13/13 با `engine-echo` واقعی (تست‌های conformance 1..10 `docs/protocol.md` §14: load, job, cancel, cancel finished/unknown, bad input, shutdown, result >64KB, result >8MB chunked, cancel during streaming, bulk bidirectional، به‌علاوه start-before-load، EOF، invalid mode) — exit 0.
ایرادهایی که تست‌ها پیدا کردند و رفع شد:
- writer thread هرگز نمی‌بست چون reader/shared یک clone از sender نگه می‌داشت → `runtime.rs` با `inference_done` (AtomicBool) و `recv_timeout(20ms)` اصلاح شد.
- `cancel` وسط job idle بین ورودی‌ها فقط فلگ می‌گذاشت و `cancelled` نمی‌فرستاد → `Cancel` arm در `runtime.rs` job را بی‌درنگ می‌بندد و `cancelled` می‌فرستد.
- race: `cancel` پیش از پردازش `start` → ارسال `Cancel` از reader به inference و `mark_cancelled()`.
- `cancel` با `job_id` ناسازگار نباید job فعال را لغو کند → بررسی `active_id == jid` در reader.
- نوع پیام ناشناخته کد `protocol_error` می‌داد → کد `unknown_type` (`is_known_type` در `message.rs`).
- پس از cancel، ورودی‌های باقی‌مانده job لغوشده با `invalid_state` پاسخ می‌گرفتند → بی‌صدا دور ریخته می‌شوند (`cancelled_job`).
- خطای callback پس از cancel به‌جای `cancelled` به `error` تبدیل می‌شد → cancel اولویت دارد.

### Card 5 — Python host core (Completed برای بخش بدون دانلود)
فایل‌ها: `apps/server/pyproject.toml`, `requirements.txt`, `avakit/{config.py,main.py,domain/{errors,protocol,engine,job,artifact}.py,infrastructure/{paths,protocol_client,registry,supervisor}.py,presentation/{errors,schemas,security,state,websocket.py,routers/{engines,jobs}.py}}`, `tests/conftest.py`, `tests/test_infrastructure/{test_protocol_client.py,test_supervisor.py,test_engines_real.py}`, `tests/test_presentation/test_api.py`.
- Supervisor: spawn با `start_new_session=True`، بررسی hello (protocol/id/version)، load timeout، cancel timeout، shutdown 3s سپس `os.killpg(SIGKILL)`، جداسازی stderr به فایل لاگ، محیط محدود `_engine_env()`.
- امنیت API محلی (`security.py` + middleware در `main.py`): بررسی Host header (loopback + پورت)، بررسی Origin، token اجباری (`X-Avakit-Token` / `?token=` برای WebSocket) برای درخواست‌های mutating.
- `create_app` / `GET /api/health`، `/api/engines`, `/api/engines/{id}`, `/api/engines/scan`, `/api/jobs`, `/api/jobs/{id}`, `/api/jobs/{id}/cancel`, `/api/jobs`, `/ws`.
خروجی‌های واقعی (از ریشه `/home/amiram/multi_text`):
```
$ cargo fmt --check
exit=0
$ cargo clippy --workspace --offline --all-targets -- -D warnings
exit=0
$ cargo test --workspace --offline
exit=0  (41 tests in engine-protocol/engine-sdk/echo + 42 in fa-text + 14 upstream tinyasr; 0 failed)
$ python3 -m pytest -q
53 passed in 43.31s
exit=0
```
- `python3 -m pytest` شامل 12 تست integration واقعی `test_engines_real.py` (tinyasr و pokka با مدل‌های واقعی `~/avakit-data/models/`) است که حدود 120 ثانیه طول می‌کشد (در اجرای کامل اخیر به‌دلیل کش build سریع‌تر بود: 43 ثانیه).
- `npm run lint && npm run build` هنوز امکان‌پذیر نیست چون `apps/web/package.json` وجود ندارد (Card 3/فرانت‌اند) و بسته‌های npm در کش نیستند (نیاز به دانلود).
- `cargo clippy --workspace --offline --all-targets -- -D warnings` exit=0؛ در `engines/tinyasr/vendor/tinyasr/Cargo.toml` یک بخش `[lints]` محلی اضافه شده تا کد upstream tinyasr (که ده‌ها lint در Rust 1.99 دارد) باعث شکست workspace نشود.
- یک خط تست upstream در `engines/tinyasr/vendor/tinyasr/src/kernels.rs` (`pack_act(&a, m, k, g, false)` → `pack_act(&a, m, k, g)`) با HEAD فعلی upstream هم‌راستا شد چون `cargo test --workspace` آن را کامپایل می‌کرد.

### Card 13a — crates/fa-text (Completed)
فایل‌ها: `crates/fa-text/Cargo.toml`, `crates/fa-text/src/{lib,digits,jalali}.rs`.
- تبدیل اعداد فارسی/عربی به کلمه، تاریخ جلالی (و تبدیل میلادی به جلالی)، درصد، دلار، واحدها (°C/°F/km/h)، نیم‌فاصله (`fix_zwnj`)، پایپ‌لاین `normalize_for_tts`.
- `cargo test --offline -p fa-text`: 42 passed، 0 failed، exit 0.
- 5 تست اولیه شکست خوردند: 4 انتظار تست اشتباه بود (تاریخ 2026-12-25 = 1405/10/04؛ «هزار» بدون «یک»؛ `12:30` → «دوازده:سی») و 1 باگ واقعی ترتیب پایپ‌لاین (تبدیل عدد پیش از تشخیص تاریخ/درصد) که اصلاح شد.

### Card 10 و 13 — engines/tinyasr و engines/pokka (Completed برای بخش بدون دانلود)
فایل‌ها: `engines/tinyasr/{Cargo.toml,engine.json,src/main.rs,vendor/tinyasr/...}`, `engines/pokka/{Cargo.toml,engine.json,src/main.rs}`.
- tinyasr: `Session` (streaming) روی thread کارگر، `partial` با committed/provisional، `result` با `text`/`segments`/`meta`، ورودی 16kHz مونو f32، خطای `invalid_input` برای زبان نامعتبر یا ورودی متنی، switch بین `en-fa` و `shenava-rizeh-v1.6` با `load` جدید.
- pokka: `PokkaModel::from_dir(bundle, false)`، `PokkaFrontend::from_bundle_dir`، `resolve_voice`، `stream_until` برای cancel، `RAYON_NUM_THREADS` از `params.threads`، نرمال‌سازی `fa-text` برای `fa`.
- تست‌های واقعی (`test_engines_real.py`): STT روی 5 ثانیه از `/home/amiram/avakit-test/stt-fa.wav` با `en-fa` و `shenava` (partial زنده، segments، result، exit 0)، cancel در حین پردازش و job بعدی، TTS فارسی (chunks `audio_out` 24kHz، `samples` برابر جمع chunkها، `threads=4` → 1 worker `pokka-cpu-*`)، نرمال‌سازی فارسی، خطاهای مدل ناموجود/متن خالی، cancel در حین تولید. 12/12 passed.
- `engine-sdk` اضافه شد: callback اختیاری `Engine::cancel` که پیش از `cancelled` پایانی صدا زده می‌شود.
- `engine-protocol`/Python manifest: نام فایل مدل حالا مسیر نسبی امن (مثل `voices/voices.json`، `assets/en_gb.json.gz`) را می‌پذیرد.
- Supervisor: `exec_path.resolve()` برای اطمینان از مسیر مطلق (پروسه با `cwd=engine_dir` اجرا می‌شود).

### Card 2 — Denoise و OCR (Blocked در انتظار تأیید دانلود)
انجام نشده: هیچ فایل دانلود/نصب نشد و `spikes/denoise` یا `spikes/ocr` ساخته نشد.
- `sherpa-onnx 2.0.4` و `sherpa-onnx-sys 2.0.4` در کش Cargo نیستند و آرشیو native `sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2` (25,417,761 B، sha256 `26b2dcc7d07885bf3d0662c656bd6f8bdd24f83dad024fead68b1571aba052ed`) دانلود نشده است.
- `ort 2.0.0-rc.15` و `ort-sys 2.0.0-rc.15` در کش Cargo نیستند و آرشیو ONNX Runtime `x86_64-unknown-linux-gnu.tar.lzma2` (10,744,417 B، sha256 `02aac0d3b4927026292088986d7a377c657c88761b1c068be217a67b35447678`) دانلود نشده است.
- `pypdfium2` در محیط اصلی نصب نیست (فقط در venv جدا `~/AI/Bina-0.4-Microscopy/venv` نسخه 5.16.0 موجود است).
- مدل‌های Rust باینا (`det_main.onnx`/`det_print.onnx` با هش‌های رسمی) روی دیسک نیستند (نسخه پایتونی آن‌ها در `~/AI/Bina-0.4-Microscopy/` موجود است و هش متفاوتی دارد).
- DPDFNet baseline sherpa در `/tmp/newdl/dpdfnet_baseline_sherpa.onnx` موجود است (8,791,035 B، sha256 `debaf0e8893479fca91b8b4c1eae8db195aa8980ccc9012f5809fde2b738151a`).
فهرست کامل و نیازمند تأیید در `docs/audit.md` بخش «وابستگی‌های ناقص» آمده است.

---

## Card 2: Spike Denoise و OCR روی Linux/WSL

تاریخ: 2026-12-25. وضعیت: Completed برای بخش بدون دانلود و تست‌های موتور/ورودی؛ اجرای کامل با pypdfium2 در venv پروژه انجام شد.

### هدف
تکمیل `spikes/denoise` و `spikes/ocr` طبق PLAN، و پیاده‌سازی واقعی موتورهای Denoise (DPDFNet با sherpa-onnx) و OCR (Bina Rust) همراه AudioIO (ffmpeg + pypdfium2) در host.

### فایل‌های ایجادشده
- `engines/dpdfnet/{Cargo.toml,engine.json,src/main.rs}` — موتور Denoise با `sherpa-onnx = "=2.0.4"`، `OfflineSpeechDenoiser`، DPDFNet config، `threads` → `num_threads`، `attenuation_limit_db`.
- `engines/bina/{Cargo.toml,engine.json,src/main.rs}` — موتور OCR بر پایه `Reza2kn/Bina-0.4-Microscopy-Rust` (`126d4cc0…`، CC BY-NC 4.0) روی `ort = "=2.0.0-rc.15"`؛ فقط CLI `main` و موتور `tract` حذف شد و `Engine` trait اضافه شد؛ اصلاحات lint بدون تغییر رفتار اعمال شد.
- `apps/server/avakit/infrastructure/audio_io.py` — `decode_audio_to_f32` (ffmpeg)، `pdf_page_count`، `render_pdf_pages` (pypdfium2، 200 DPI، نام `<artifact-id>-p001.png`، سقف ۲۰۰ صفحه و ۴۰ مگاپیکسل در صفحه).
- `apps/server/avakit/application/job_runner.py` — انتقال `AppState`/`run_job_task`/`start_job`/`cancel_job` به لایه application به همراه آماده‌سازی ورودی‌ها (decode صوت با ffmpeg، بسط PDF به صفحات تصویری و تجمیع نتیجه با `\n\n` و `page` در خطوط). `presentation/state.py` صرفاً re-export است.
- `apps/server/tests/test_infrastructure/test_audio_io.py` (۱۸ تست)، `apps/server/tests/test_infrastructure/test_engines_card2.py` (۱۱ تست واقعی با مدل‌ها)، `apps/server/tests/test_presentation/test_api_card2.py` (۴ تست end-to-end از FastAPI).

### فایل‌های تغییرکرده
- `Cargo.toml` (اعضای workspace: `engines/dpdfnet`، `engines/bina`)، `Cargo.lock` (۲۰۷ ورودی جدید از جمله sherpa-onnx 2.0.4 و ort 2.0.0-rc.15).
- `apps/server/avakit/domain/job.py` (`to_dict` حالا `result`، `audio_rate`، `audio_samples` را هم برمی‌گرداند).
- `apps/server/avakit/infrastructure/supervisor.py` (`exec_path.resolve()`).
- `crates/engine-protocol/src/manifest.rs` و `apps/server/avakit/domain/engine.py` (نام فایل مدل می‌تواند مسیر نسبی امن مثل `voices/voices.json` یا `assets/*.gz` باشد؛ `..`، مسیر مطلق، `\` و `:` رد می‌شوند).
- `.gitignore` (باینری‌های کپی‌شده `engines/*/engine-*`).
- `docs/spikes.md` (بخش Card 2).

### وابستگی‌ها (فقط موارد مجاز؛ همه خارج از ریپو در `~/avakit-data/`)
- sherpa-onnx v2.0.4 Linux x64 static archive: 25,417,761 B، sha256 `26b2dcc7d07885bf3d0662c656bd6f8bdd24f83dad024fead68b1571aba052ed` — مطابق audit ✔
- ONNX Runtime archive (ort-sys 2.0.0-rc.15): 10,744,417 B، sha256 `02aac0d3b4927026292088986d7a377c657c88761b1c068be217a67b35447678` — مطابق audit ✔ (آرشیو خام LZMA2 است و با Python lzma باز شد؛ خروجی `libonnxruntime.a` 111,701,892 B، sha256 `184360cecb39400bc59f98269ed179f4925bf75dd11be084604f4070edbf1493`)
- Bina `det_main.onnx`: 2,850,005 B، `7e7c165543674861b21d38fe69705ad4ca651cdc068cf28ca1fbf8a93cade48b` ✔
- Bina `det_print.onnx`: 2,849,985 B، `1dc6aea3a33db941c0cb991d9820dc81cdbd3e8807aa9ef5a4b9b60d207bd8ff` ✔
- فایل‌های موجود (بدون دانلود مجدد): `reader.onnx` 32,591,463 B `59033bc3…` ✔، `vocab.json` 20,007 B `d4330d46…` ✔، `vocab_bidi.json` 32,861 B `a19b9213…` ✔، `dpdfnet_baseline.onnx` 8,791,035 B `debaf0e8…` ✔
- crateهای `sherpa-onnx`/`sherpa-onnx-sys` 2.0.4، `ort`/`ort-sys` 2.0.0-rc.15 و وابستگی‌های transitive از mirror پیکربندی‌شده Cargo (Cargo.lock قفل شده؛ `cargo update` اجرا نشد).
- `pypdfium2==5.16.0` فقط در `apps/server/.venv` (python3 -m venv --system-site-packages + pip install --no-deps)؛ در محیط global چیزی نصب نشد.
- هیچ دانلود جدیدی برای DPDFNet انجام نشد؛ Torch/onnx/onnxscript/fast-dpdfnet نصب نشدند (تأخیر به Card 12).

### دستورات اجراشده و خروجی واقعی
محیط build برای موتورها (بدون دانلود تکراری؛ `target/sherpa-onnx-prebuilt/` کش می‌شود و `~/.cache/ort.pyke.io` ساخته نمی‌شود):
```
$ export SHERPA_ONNX_ARCHIVE_DIR=/home/amiram/avakit-data/build/sherpa-onnx
$ export ORT_LIB_PATH=/home/amiram/avakit-data/build/ort/lib
$ cargo fmt --check
exit=0
$ cargo clippy --workspace --offline --all-targets -- -D warnings
Finished `dev` profile [optimized] target(s) in 0.31s
exit=0
$ cargo test --workspace --offline
(engine-protocol 7+7+4+4، engine-sdk 5 unit + 13 integration، fa-text 42، tinyasr 14 + 1 doc؛ 0 failed)
exit=0
$ apps/server/.venv/bin/python -m pytest -q
86 passed in 29.09s
exit=0
$ python3 -m pytest -q
79 passed, 7 skipped in 27.62s
exit=0
```
- `npm run lint && npm run build`: در Card 3 (commit `cdee616`) با اسکلت `apps/web` و node_modules موجود محلی اجرا شد؛ exit=0 (بدون دانلود npm؛ `package-lock.json` هنوز ساخته نشده).
- بازاجرای pytest در پایان Card 2 (شامل تست‌های Card 3 تا 6):
```
$ apps/server/.venv/bin/python -m pytest -q
86 passed in 79.35s
exit=0
```
- اجرای اسکریپت‌های spike (هر اندازه‌گیری ۳ پروسه جدا، هر پروسه یک load و یک پردازش، release):
```
$ /usr/bin/time -v apps/server/.venv/bin/python spikes/denoise/run.py --input ~/avakit-data/test-inputs/noisy-10s.wav --model-dir ~/avakit-data/models/dpdfnet --out ~/avakit-data/test-inputs/denoised-spike.run1.wav --threads 4
{"engine": "dpdfnet", "status": "done", "error_code": null, "input_samples": 160000, "output_samples": 160000, "input_rate": 16000, "output_rate": 16000, "duration_s": 10.0, "load_ms": 129.37, "proc_ms": 833.92, "rtf": 0.0834, "rms_in_db": -27.45, "rms_out_db": -29.41, "out": "/home/amiram/avakit-data/test-inputs/denoised-spike.run1.wav"}
$ /usr/bin/time -v apps/server/.venv/bin/python spikes/ocr/run.py --input ~/avakit-data/test-inputs/ocr-test.png --model-dir ~/avakit-data/models/bina/microscopy --out-dir ~/avakit-out/ocr-png --threads 4
{"engine": "bina", "input": "/home/amiram/avakit-data/test-inputs/ocr-test.png", "input_kind": "image", "pages": 1, "statuses": ["done"], "error_codes": [null], "line_counts": [3], "load_ms": 235.1, "proc_ms": 211.76, "out_txt": "/home/amiram/avakit-out/ocr-png/ocr-test.txt", "out_json": "/home/amiram/avakit-out/ocr-png/ocr-test.json", "text_preview": "این یک متن آزمایشی فارسی است.\nسال ۱۴۰۴ و عدد ۳۰ را بخوانید.\nنرم‌افزار آواز کیت آماده است."}
$ /usr/bin/time -v apps/server/.venv/bin/python spikes/ocr/run.py --input ~/avakit-data/test-inputs/ocr-test-2page.pdf --model-dir ~/avakit-data/models/bina/microscopy --out-dir ~/avakit-out/ocr-pdf --threads 4
{"engine": "bina", "input": "/home/amiram/avakit-data/test-inputs/ocr-test-2page.pdf", "input_kind": "pdf", "pages": 2, "statuses": ["done", "done"], "error_codes": [null, null], "line_counts": [3, 3], "load_ms": 217.85, "proc_ms": 939.15, "out_txt": "/home/amiram/avakit-out/ocr-pdf/ocr-test-2page.txt", "out_json": "/home/amiram/avakit-out/ocr-pdf/ocr-test-2page.json", "text_preview": "صفحه اول سند آزمایشی\nکتاب انسان خردمند در سال ۱۳۹۳ منتشر شد.\nاین صفحه با نرم‌افزار آواز کیت خوانده می‌شود.\n\nصفحه دوم سند آزمایشی\nتبدیل گفتار به متن و تصویر به متن آفلاین است.\nشماره تماس: ۱۲۳۴۵۶۷۸۹"}
```
میانه ۳ پروسه: Denoise load 108.44 ms، proc 800.31 ms، RTF 0.0800، RSS 56,232 KB؛ OCR PNG load 245.46 ms، proc 211.76 ms، RSS 216,148 KB؛ OCR PDF load 250.46 ms، proc 935.37 ms، RSS 462,836 KB. جزئیات کامل در `docs/spikes.md`.

### نتایج واقعی موتورها
- **Denoise (`engine-dpdfnet`) روی `noisy-10s.wav`**: status done، exit 0، ورودی 160,000 نمونه → خروجی 160,000 نمونه با نرخ 16000Hz؛ SNR نسبت به صوت تمیز از 4.75 dB به 9.48 dB رسید (همبستگی 0.9765)؛ load_s 0.106، proc_s 0.536.
- **OCR (`engine-bina`)**:
  - `demo.png` (نمونه خود Bina): 4 خط دقیق، 0.326 s.
  - `ocr-test.png` (ساخته‌شده با فونت Vazirmatn): 3 خط دقیق شامل «۱۴۰۴» و «۳۰»، 0.178 s.
  - PDF دوصفحه‌ای `ocr-test-2page.pdf`: رندر صفحات با `pypdfium2 5.16.0` در 200 DPI (1654×2339) و OCR صفحه‌به‌صفحه: هر صفحه 3 خط دقیق (متن و شماره تماس «۱۲۳۴۵۶۷۸۹»).
  - تست end-to-end FastAPI (`POST /api/jobs` با `engine_id=bina` و فایل PDF): `meta.page_count=2`، ۶ خط با شماره صفحه ۱ و ۲، متن کامل ادغام‌شده.
- **تست‌های خطا/ورودی نامعتبر**: صوت 24kHz به dpdfnet → `invalid_input`؛ صوت خالی → `invalid_input`؛ متن به dpdfnet → `invalid_input`؛ مدل ناموجود → `model_not_found`؛ تصویر خراب/ناشناخته/نبودن فایل/صوت به bina → `invalid_input`؛ مدل ناموجود → `model_not_found`؛ فایل HTML/پسوند نامعتبر در host → `invalid_input`؛ PDF خراب → `invalid_input`؛ سقف صفحات و طول صوت → `resource_exhausted`.

### ایرادهای پیدا شده و رفع‌شده
1. `run_job_task` وقتی قبل از صفحه اول PDF یا قبل از اجرای engine رویداد cancel می‌رسید، job را بدون کد خطا error می‌کرد → اصلاح شد تا صفحه اول به engine برسد و cancel با `cancelled` بسته شود.
2. `engines/bina/src/main.rs` با 10 خطای clippy و فرمت‌بندی ناهماهنگ → اصلاحات بدون تغییر رفتار + `cargo fmt`.
3. Supervisor با مسیر نسبی engine شکست می‌خورد (`cwd=engine_dir`) → `resolve()`.
4. اعتبارسنج manifest نام فایل‌های داخل زیرپوشه‌های bundle (pokka `voices/…`, `assets/…`) را رد می‌کرد → اصلاح در Python و Rust.

### ایرادهای باقی‌مانده
- «تأیید شنیداری» خروجی TTS/Denoise توسط مالک: من نمی‌توانم آن را تأیید کنم؛ مسیر فایل‌ها: `~/avakit-out/tts-*.wav` و `~/avakit-data/test-inputs/denoised-10s.wav` (از ویندوز: `\\wsl.localhost\Ubuntu-24.04\home\amiram\...`).
- `npm run lint && npm run build` (نیاز به Card 3 و دانلود بسته‌های npm).
- بهینه‌سازی t1 با fast-dpdfnet (Card 12، نیاز به torch/onnx/onnxscript).

### Commit
`4eff0a3` — `card-02: add denoise (dpdfnet) and ocr (bina) engines with AudioIO and tests`

---

## Card 3: اسکلت monorepo و CI (بخش بدون دانلود)

تاریخ: 2026-12-25. وضعیت: Completed برای بخش قابل اجرا بدون دانلود npm؛ `apps/web` با symlink به بسته‌های محلی موجود سیستم تأیید شد.

### هدف
ایجاد ساختار ریشه طبق `docs/structure.md` و `.github/workflows/ci.yml` تا دستورهای تأیید AGENTS.md از ریشه کار کنند.

### فایل‌های ایجادشده
- `LICENSE` (متن کامل GPL-3.0، کپی از `spikes/stt/vendor/tinyasr/LICENSE`)، `LICENSE_NOTICES.md` (فهرست لایسنس همه اجزا از جمله Bina CC BY-NC 4.0، PDFium، Vazirmatn OFL).
- `README.md` (معرفی کوتاه، requirements، build آفلاین با `SHERPA_ONNX_ARCHIVE_DIR`/`ORT_LIB_PATH`، `run.sh`، تست‌ها، لایسنس).
- `run.sh` — ساخت venv در صورت نبود، تولید `AVAKIT_TOKEN`، اجرای `uvicorn avakit.main:create_app --factory` روی `127.0.0.1:8765` (یا `AVAKIT_HOST`/`AVAKIT_PORT`) با `cwd` سرور.
- `pytest.ini` در ریشه (`testpaths = apps/server/tests`, `pythonpath = apps/server`, `asyncio_mode = auto`) تا `python3 -m pytest` از ریشه کار کند.
- `.github/workflows/ci.yml` با سه job: `rust` (fmt، clippy، test؛ دانلود آرشیوهای native با بررسی SHA-256 و قرار دادن در `~/avakit-data/build` تا build scriptها خودشان دانلود نکنند)، `python` (ffmpeg، requirements، pytest)، `web` (npm install، lint، build).
- `.gitignore`: افزوده شد `dist/`؛ باینری‌های کپی‌شده در `engines/*/engine-*` و `node_modules/` و `.venv/` نادیده گرفته می‌شوند.
- `apps/web/` اسکلت کامل: `package.json`، `index.html`، `tsconfig.json`، `vite.config.ts`، `eslint.config.js`، فونت‌های Vazirmatn (woff2 + OFL.txt)، `src/{main.tsx,App.tsx,index.css,api/{client,engines,jobs}.ts,types/api.ts}`.
  - `App.tsx` فهرست هسته‌ها را از `GET /api/engines` می‌خواند و چهار بخش STT/Denoise/TTS/OCR را از روی `kind` manifest نشان می‌دهد (بدون نام هسته hardcode).
- `apps/server/avakit/main.py`: `create_app` اکنون `Settings.from_env()` را می‌خواند تا `AVAKIT_HOST`/`AVAKIT_PORT`/`AVAKIT_DATA_DIR` در `run.sh` اثر کنند.

### دستورهای تأیید از ریشه و خروجی واقعی
با `SHERPA_ONNX_ARCHIVE_DIR=/home/amiram/avakit-data/build/sherpa-onnx` و `ORT_LIB_PATH=/home/amiram/avakit-data/build/ort/lib`:
```
$ cargo fmt --check
exit=0
$ cargo clippy --workspace -- -D warnings
Finished `dev` profile [unoptimized + debuginfo] target(s) in 1.58s
exit=0
$ cargo test --workspace
(engine-protocol 22، engine-sdk 5+13، fa-text 42، tinyasr 14+1 doc؛ 0 failed)
exit=0
$ python3 -m pytest -q
79 passed, 7 skipped in 28.02s
exit=0
```
- `pytest` سیستم (بدون pypdfium2 در global) ۷ تست وابسته به pypdfium2 را skip می‌کند؛ با venv پروژه `apps/server/.venv/bin/python -m pytest -q` ۸۶ تست همه pass شدند.
- `apps/web`:
  ```
  $ cd apps/web && npm run lint
  > eslint .
  exit=0
  $ cd apps/web && npm run build
  > tsc --noEmit && vite build
  ✓ 18 modules transformed.
  dist/assets/index-…css   13.57 kB │ gzip:  3.50 kB
  dist/assets/index-…js   223.13 kB │ gzip: 70.08 kB
  ✓ built in 197ms
  exit=0
  ```
  (برای این اجرا `apps/web/node_modules` موقتاً با symlink به بسته‌های موجود در دیگر پروژه‌های همین سیستم ساخته شد: react/react-dom 19.3.x، vite 8.3.8، @vitejs/plugin-react 6.3.0، @tailwindcss/vite 4.3.3، tailwindcss 4.3.3، typescript 5.9.3، eslint 9.39.4، typescript-eslint 8.76.0، eslint-plugin-react-hooks 7.1.1، globals 14.0.0؛ هیچ بسته‌ای دانلود نشد. این symlinkها commit نمی‌شوند و `package-lock.json` هنوز ساخته نشده است.)
- `run.sh`:
  ```
  $ timeout 6 ./run.sh & curl -s http://127.0.0.1:8765/api/health
  http=200
  {"status":"ok","protocol":1,"engines":[]}
  ```
  و در شات‌داون: `Application shutdown complete.` / `Finished server process`.

### موارد باقی‌مانده
- تأیید CI واقعی روی GitHub (`ubuntu-latest`) انجام نشد چون ریپو remote ندارد و workflow فقط به‌صورت YAML معتبر است (اجرای محلی دستورها انجام شد).
- `apps/web/package-lock.json` هنگام اولین `npm install` ساخته می‌شود (نیاز به دانلود npm).
- UI کامل (صفحات STT/Denoise/TTS/OCR/...) در کارت‌های ۱۱، ۱۴، ۱۵، ۱۶ و ۱۸ خواهد آمد؛ فعلاً اسکلت و نمایش فهرست هسته‌ها است.

---

## Card 6: ابزار `tools/engine-conformance`

تاریخ: 2026-12-25. وضعیت: Completed.

### هدف
ابزار CLI برای spawn واقعی هر هسته و اجرای ۱۰ سناریوی اجباری `docs/protocol.md` §۱۴: `engine-conformance --manifest path/to/engine.json`.

### فایل‌های ایجادشده
- `tools/engine-conformance/Cargo.toml` (وابستگی فقط `engine-protocol` و `serde_json` از کش)
- `tools/engine-conformance/src/lib.rs` — `run_scenarios(cfg, only)` و `Outcome`
- `tools/engine-conformance/src/main.rs` — CLI با گزینه‌های `--manifest`، `--model-id`، `--model-dir`، `--load-params`، `--params`، `--cancel-params`، `--big64k-params`، `--big8m-params`، `--input-file`، `--text`، `--timeout`، `--only`
- `tools/engine-conformance/src/harness.rs` — Process/Session، watchdog timeout، `InputKind` (audio/text/file)، `audio_in`/`text_in`/`file_in` helpers
- `tools/engine-conformance/src/scenario_load.rs` (تست ۱)
- `tools/engine-conformance/src/scenario_job.rs` (تست ۲)
- `tools/engine-conformance/src/scenario_cancel.rs` (تست ۳ و ۴)
- `tools/engine-conformance/src/scenario_bad_input.rs` (تست ۵)
- `tools/engine-conformance/src/scenario_shutdown.rs` (تست ۶)
- `tools/engine-conformance/src/scenario_large_result_64kb.rs` (تست ۷)
- `tools/engine-conformance/src/scenario_large_result_8mb.rs` (تست ۸)
- `tools/engine-conformance/src/scenario_cancel_streaming.rs` (تست ۹)
- `tools/engine-conformance/src/scenario_bidirectional_bulk.rs` (تست ۱۰)
- `tools/engine-conformance/tests/echo_conformance.rs` — تست `cargo test` که همه ۱۰ سناریو را روی `engine-echo` اجرا می‌کند

### فایل‌های تغییرکرده
- `crates/engine-protocol/src/manifest.rs` — افزودن `EngineManifest::accept_types()` (هم‌نام با پیاده‌سازی Python)
- `crates/engine-sdk/src/runtime.rs` — مسیر «لغو پیش از پردازش ورودی بعدی» حالا `engine.cancel(ctx)` را صدا می‌زند؛ لاگ گمراه‌کننده `cancel ignored` پس از لغو موفق حذف شد
- `engines/echo/src/main.rs` — پاکسازی جزئی
- `Cargo.toml`/`Cargo.lock` — افزودن `tools/engine-conformance` به workspace

### دستورها و خروجی واقعی
اجرا روی echo (build debug):
```
$ ./target/debug/engine-conformance --manifest /tmp/conf_echo/engine.json --model-id echo --model-dir /tmp --cancel-params '{"delay_ms":100}' --timeout 30
PASS  1. load: hello ok (protocol=1, id=echo, version=0.1.0); ready ok (output_rate=None)
PASS  2. job: job done: 1 result frame(s), result text chars=47, input kind=Audio; second job also done
PASS  3. cancel: exactly one `cancelled` in 0.102s; next job done without restart
PASS  4. cancel finished/unknown: cancels for finished/unknown jobs produced no protocol reply; next job done
PASS  5. bad input: unknown_type + protocol_error (invalid JSON), fatal protocol_error for header/payload over limit; fresh engine job ok
PASS  6. shutdown: shutdown -> exit code 0 in 0.020s
PASS  7. result > 64KB: result payload 80075 bytes (> 64KB), 1 frame(s), text chars=40000, header stayed small
PASS  8. result > 8MB: 2 chunks, last final=true, reconstruction 4500000 chars matches meta.chars=4500000
PASS  9. cancel during streaming: cancel during streaming (streaming messages observed=true) -> exactly one `cancelled` in 0.102s; next job done on same process
PASS  10. bulk bidirectional: 300 audio_in frames (480000 samples) sent while 300 partial + 300 progress + 0 audio_out received; result received; no deadlock
SUMMARY passed=10 failed=0 skipped=0
exit=0
```
تست workspace:
```
$ cargo test --offline -p engine-conformance
test echo_passes_all_conformance_scenarios ... ok
test result: ok. 1 passed; 0 failed
$ cargo fmt --check        exit=0
$ cargo clippy --workspace --offline --all-targets -- -D warnings   exit=0
$ cargo test --workspace --offline   exit=0
```
### نتیجه
- `engines/echo` همه ۱۰ تست conformance را پاس می‌کند.
- تست ۷ (نتیجه > 64KB: 80,075 بایت در payload، هدر کوچک) و تست ۸ (نتیجه > 8MB: ۲ chunk پیوسته، `final` فقط در آخری) پاس شدند.
- برای هسته‌های واقعی (tinyasr/pokka/dpdfnet/bina) این ابزار قابل اجراست، ولی تست‌های ۷ و ۸ به پارامترهای خروجی بزرگ مخصوص هر هسته نیاز دارند (`--big64k-params`/`--big8m-params`) و تست‌های ۹ و ۱۰ فقط هسته‌های audio دارند.
---
## Card 7: ArtifactStore و Library
تاریخ: 2026-12-25. وضعیت: Completed.
Commit: `1704914` — `card-07: add ArtifactStore (SQLite + files), Library API and /library page`
### فایل‌های ایجادشده
- `apps/server/avakit/domain/artifact.py`
- `apps/server/avakit/infrastructure/artifact_store.py`
- `apps/server/avakit/presentation/routers/artifacts.py`
- `apps/server/tests/test_infrastructure/test_artifact_store.py`
- `apps/server/tests/test_presentation/test_api_card7.py`
- `apps/web/src/api/artifacts.ts`, `apps/web/src/pages/LibraryPage.tsx`
### فایل‌های تغییرکرده
- `apps/server/avakit/infrastructure/db.py` (migration 1: جدول `artifacts`)، `application/job_runner.py` (ذخیره artifact هر job موفق، `send_artifact_to_engine`، `artifact_accepts_target`)، `presentation/routers/jobs.py`، `apps/web/src/App.tsx`, `components/Layout.tsx`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_artifact_store.py
15 passed in 0.73s
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card7.py
14 passed in 2.30s
```
### نتیجه
- ساخت، خواندن، حذف (فرزندان حفظ و `parent_id=NULL`)، زنجیره parent، دریافت فایل (`?download=true`، پشتیبانی Range)، «ارسال به…» بر اساس `accepts` هسته‌ها، صفحه `/library`.
- ذخیره artifact در jobهای موفق: audio (WAV)، text، و خروجی‌های موتور؛ `artifact_id`/`artifact_ids` در پاسخ job.
- E2E مرورگر (Firefox، `http://localhost:8799/library`): فهرست خروجی‌ها، پخش صدا (`/api/artifacts/<id>/content?token=...`)، دریافت فایل، حذف و لینک «مشتق از» دیده شد.
- تست‌های این کارت بعد از تغییرات کارت‌های ۱۱–۱۸ هم پاس می‌شوند (اجرای نهایی در انتهای سند).
---
## Card 8: ModelManager و صفحه /models
تاریخ: 2026-12-25. وضعیت: Completed.
Commit: `b8456d5` — `card-08: add ModelManager (resume download, sha256, local import, gz) and /models page`
### فایل‌های ایجادشده
- `apps/server/avakit/infrastructure/model_manager.py` (`ModelManager`, `verify_file`, `verify_stored`, `finalize_source`, `ModelStatus`, `FileStatus`)
- `apps/server/tests/test_infrastructure/test_model_manager.py`
- `apps/server/tests/test_presentation/test_api_card8.py`
- `apps/web/src/api/models.ts`, `apps/web/src/pages/ModelsPage.tsx`
### فایل‌های تغییرکرده
- `apps/server/avakit/infrastructure/db.py` (migration 2: جدول `model_state`)
- `apps/server/avakit/presentation/routers/models.py` (`GET /api/models`, `GET /api/models/{engine}/{model}`, `POST .../download`, `POST .../import`, `POST .../import-upload`)
- `apps/server/avakit/application/job_runner.py` (`resolve_model_dir`: استفاده خودکار از مدل نصب و تأییدشده)
- `apps/web/src/App.tsx`, `components/Layout.tsx`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_model_manager.py
38 passed in 8.44s
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card8.py
23 passed in 13.37s
```
### نتیجه
- دانلود با resume (HTTP Range؛ پاسخ 206 با `Content-Range` بررسی می‌شود، پاسخ 200 از صفر شروع می‌کند)، بررسی SHA-256 و size، import از مسیر محلی و آپلود مرورگر، پشتیبانی `.gz` و `uncompressed_sha256`/`uncompressed_size`، نمایش لایسنس و هشدار غیرتجاری، صفحه `/models` با وضعیت هر فایل و نوار پیشرفت.
- هیچ دانلودی خودکار انجام نمی‌شود؛ فقط با درخواست صریح.
- نصب model pack از فایل zip در کارت ۱۵ به همین ماژول اضافه شد (`import_zip`).
---
## Card 9: AudioIO در host پایتون
تاریخ: 2026-12-25. وضعیت: Completed.
Commits: `4eff0a3` (AudioIO اولیه), `5303e68` — `card-09: add streaming PCM16/WAV helpers to AudioIO`
### فایل‌های ایجادشده/تغییرکرده
- `apps/server/avakit/infrastructure/audio_io.py` (`decode_audio_to_f32`, `encode_f32_to_wav`, `render_pdf_pages`, `wav_pcm16_chunks`, `SUPPORTED_AUDIO_EXT`, `SUPPORTED_IMAGE_EXT`)
- `apps/server/tests/test_infrastructure/test_audio_io.py`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_audio_io.py
21 passed in 2.29s
```
### نتیجه
- هر ۵ فرمت صوتی (WAV/MP3/OGG/FLAC/M4A) با `ffmpeg` به f32le mono در نرخ موردنظر تبدیل می‌شوند؛ PDF چندصفحه‌ای با `pypdfium2` در ۲۰۰ DPI (قابل تنظیم) رندر می‌شود؛ سقف تعداد صفحه (`max_pdf_pages`) و سقف پیکسل هر صفحه اعمال می‌شود؛ `wav_pcm16_chunks` برای پخش زنده TTS و ذخیره WAV استفاده می‌شود.
- خطاهای قابل خوانا: `ffmpeg` نصب‌نباشد → `ffmpeg_not_found`؛ `pypdfium2` نصب‌نباشد → `pdfium_not_found`؛ PDF خراب → `invalid_input`.
---
## Card 10 و 13 (بخش صوتی): هسته tinyasr و pokka
تاریخ: 2026-12-25. وضعیت: Completed (بخش voice cloning و cancel در کارت ۱۳ زیر).
Commits: `9770375` — `card-10,13: add tinyasr STT engine and pokka TTS engine`, `24a20ee` — `card-13: add voice cloning from WAV reference to pokka engine, host and TTS page`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_engines_real.py
14 passed in 15.86s
$ TINYASR_X86=sse2 apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_engines_real.py -k tinyasr
6 passed, 8 deselected in 12.66s
```
### نتیجه
- tinyasr: partial زنده با `committed`/`provisional`، segments، تعویض بین `en-fa` و `shenava-rizeh-v1.6` با `load` جدید، invalid language/text، cancel حین پردازش و job بعدی. مسیر SSE2 هم با `TINYASR_X86=sse2` تست شد.
- pokka: TTS فارسی با نرمال‌سازی `fa-text`، `audio_out` با نرخ 24000، `threads` از params، cancel حین تولید، خطای bundle نبود، voice cloning از مرجع WAV (نرخ 24000 مونو، حداکثر ۵ ثانیه) با الزام `voice_consent=true` (تست‌ها: `test_pokka_voice_cloning_from_wav_reference`، `test_pokka_voice_cloning_requires_consent`).
---
## Card 11: صفحه STT و میکروفون مرورگر
تاریخ: 2026-12-25. وضعیت: Completed.
Commits: `609be02` (host), `30254dc` (UI)
### فایل‌های ایجادشده
- `apps/server/avakit/presentation/websocket.py` — `/ws/mic` (پروتکل: `{"type":"start",...}` → `mic://started`، فریم‌های باینری f32le، `end`/`cancel`، سپس رویدادهای job و `mic://closed`)
- `apps/server/tests/test_presentation/test_ws_mic.py`
- `apps/web/src/audio/mic.ts` (AudioWorklet + fallback ScriptProcessor)، `hooks/useMicSession.ts`, `hooks/useMicSettings.ts`, `pages/SttPage.tsx`
### فایل‌های تغییرکرده
- `apps/server/avakit/application/job_runner.py` (ورودی `live` با `asyncio.Queue` و backpressure؛ `audio_overflow`)، `presentation/routers/jobs.py`, `presentation/websocket.py`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_ws_mic.py
6 passed in 1.61s
```
### نتیجه
- آپلود فایل صوتی و ضبط میکروفون (`getUserMedia` روی localhost) با ارسال PCM f32 از WebSocket؛ خروجی SRT/TXT/JSON از endpointهای export؛ لغو کار؛ محدودیت‌ها: فریم باینری حداکثر 48000*4 بایت (1 ثانیه @ 48kHz f32)، مجموع حداکثر 16000*60*30*4 بایت، طول فریم باید مضرب ۴ باشد.
- محدودیت واقعی تأییدشده در تست مرورگر: در محیط headless بدون اجازه میکروفون، `AudioContext` معلق می‌ماند؛ UI با race 300ms برای `ctx.resume()` باعث hang نمی‌شود. تست میکروفون واقعی با اجازه کاربر در مرورگر انجام می‌شود (در این محیط میکروفون وجود ندارد، پس ضبط زنده با صوت خالی تمام شد و job `done` با متن خالی برگشت).
---
## Card 12: هسته dpdfnet و صفحه /denoise
تاریخ: 2026-12-25. وضعیت: Completed.
Commits: `4eff0a3` (هسته اولیه), `5d294f3` — `card-12: add dpdfnet streaming mode (OnlineSpeechDenoiser)`
### فایل‌های ایجادشده/تغییرکرده
- `engines/dpdfnet/src/main.rs`, `engines/dpdfnet/engine.json` (پارامتر `mode`: `offline` (پیش‌فرض) | `streaming`، `attenuation_limit_db`، `threads`)
- `apps/server/tests/test_infrastructure/test_engines_card2.py` (تست‌های واقعی denoise و streaming)
- `apps/web/src/pages/DenoisePage.tsx` (پخش A/B، دو waveform، خروجی WAV)
- `tools/prepare-dpdfnet/` (کارت ۱۸)
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_engines_card2.py -k dpdfnet
6 passed
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card2.py -k "denoise"
3 passed
```
### نتیجه
- `mode=streaming` از `OnlineSpeechDenoiser` استفاده می‌کند و چند فریم `audio_out` حین پردازش ورودی می‌فرستد؛ `mode=offline` (پیش‌فرض) یک فریم خروجی کامل می‌دهد. خروجی 16 kHz مونو، طول برابر ورودی، SNR پس از حذف نویز > SNR قبل به‌اندازه > 2 dB بهتر (تست `test_dpdfnet_denoises_noisy_audio`).
- صفحه `/denoise` فایل صوتی را با ffmpeg به ۱۶kHz تبدیل، به هسته می‌فرستد و خروجی WAV را با مقایسه A/B پخش می‌کند.
- `tools/prepare-dpdfnet` در این محیط بدون نصب `onnx` در venv جدی اجرا نشد (خروجی واقعی در بخش کارت ۱۸).
---
## Card 13: هسته pokka و fa-text (و voice cloning)
تاریخ: 2026-12-25. وضعیت: Completed.
Commits: `a58fe27` (fa-text), `9770375` (pokka), `24a20ee` (voice cloning)
### فایل‌های ایجادشده/تغییرکرده
- `crates/fa-text/**` (۴۲ تست)
- `engines/pokka/src/main.rs`, `engines/pokka/engine.json` (پارامترهای `voice_clone`, `voice_consent`؛ ورودی اختیاری `{"type":"audio","rate":24000,"channels":1,"optional":true}`)
- `apps/server/avakit/application/job_runner.py` (`accepts_audio_reference`, `required_accept_types`؛ ورودی مرجع اختیاری حداکثر ۵ ثانیه)
- `apps/server/tests/test_presentation/test_api_card13.py` (۴ تست host)
- `apps/web/src/pages/TtsPage.tsx` (بخش «کپی صدا (اختیاری)»)، `lib/params.ts`, `types/api.ts`
### دستورها و خروجی واقعی
```
$ cargo test --offline -p fa-text
test result: ok. 42 passed; 0 failed
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_engines_real.py -k pokka
8 passed
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card13.py
4 passed in 1.07s
```
### نتیجه
- حداقل ۴۰ تست نرمال‌سازی: 42 تست در `fa-text`.
- cancel در حین تولید: `test_pokka_engine_cancel_during_synthesis` پاس (همان الگوی `stream_until`).
- voice cloning از WAV: `MimiEncoder::from_file` + `encode` یک latent ۳۲ بعدی به ازای هر ۸۰ms (1920 نمونه @ 24kHz) می‌سازد؛ `MAX_REFERENCE_SAMPLES = 5 * 24_000`؛ بدون `voice_consent=true` خطای `invalid_input` با نام `voice_consent`. `meta` نتیجه: `voice: "clone"`, `voice_clone: true`, `voice_frames`, `reference_samples`.
- پذیرش ورودی اختیاری فقط از manifest می‌آید: هسته‌ای که `optional` ندارد ورودی صوتی را رد می‌کند (`test_engine_without_optional_audio_rejects_audio_input`)، ورودی اختیاری مقصد «ارسال به…» نیست (`test_optional_audio_input_is_not_an_artifact_target`) و به ۵ ثانیه محدود می‌شود (`test_optional_audio_reference_is_capped_to_five_seconds`).
---
## Card 14: صفحه TTS
تاریخ: 2026-12-25. وضعیت: Completed.
Commit: `30254dc` (UI), `24a20ee` (voice cloning در UI)
### فایل‌های ایجادشده
- `apps/web/src/pages/TtsPage.tsx`, `apps/web/src/audio/wavPlayer.ts` (`StreamingWavPlayer` که `pcm16_b64` را از رویدادهای `job://audio` پشت‌سرهم پخش می‌کند)
- `apps/server/avakit/application/job_runner.py`: `on_audio_out` هر تکه را با `wav_pcm16_chunks` به `job://audio` (`pcm16_b64`, `rate`) منتشر می‌کند
### نتیجه
- پخش قبل از پایان تولید: رویدادهای `job://audio` به مرورگر می‌رسند و `StreamingWavPlayer` از همان لحظه پخش می‌کند؛ پس از پایان، WAV کامل هم به‌صورت artifact در کتابخانه و دکمه دریافت موجود است.
- `AudioContext.resume()` با race 300ms (در محیط بدون gesture واقعی مرورگر، AudioContext معلق می‌ماند و UI نباید hang کند).
- E2E مرورگر (Firefox): صفحه `/tts` هسته `pokka` و مدل `pokka-mini-q8` را از manifest نشان داد؛ job واقعی تولید گفتار فارسی در smoke test مرورگر `status=done` و artifact WAV ساخت (خط 10595 خروجی: `job=4bb9e749-9078-41da-99f9-60d48920b3db | status=done ea3e8ba94cb740dbaca35795244f7fbd None`).
---
## Card 15: هسته OCR و صفحه /ocr
تاریخ: 2026-12-26. وضعیت: Completed (با نصب model pack zip).
Commits: `4eff0a3` (هسته bina), `609be02` (host PDF میOCR), `30254dc` (صفحه /ocr), و commit نهایی کارت ۱۸ (نصب model pack zip + تست ۱۰ صفحه).
### فایل‌های ایجادشده/تغییرکرده
- `engines/bina/src/main.rs`, `engines/bina/engine.json`
- `apps/server/avakit/application/job_runner.py` (رندر PDF صفحه‌به‌صفحه با `pypdfium2`، تجمیع متن/خطوط با `page`، رویداد `job://progress` با `{page, page_count}`، cancel بین صفحات با حفظ صفحات قبلی)
- `apps/server/avakit/infrastructure/model_manager.py` (`import_zip`)
- `apps/server/avakit/presentation/routers/models.py` (`POST /api/models/{engine_id}/{model_id}/import-zip` و `import-zip-upload`)، `presentation/schemas.py` (`ImportModelPackRequest`)
- `apps/web/src/api/models.ts` (`importModelZip`, `importModelZipUpload`)، `pages/ModelsPage.tsx` (بخش «نصب model pack (فایل zip)»)
- `apps/server/tests/test_presentation/test_api_card15_ocr.py`، بهبود در `test_model_manager.py` و `test_api_card8.py`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card15_ocr.py
3 passed in 9.41s
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_model_manager.py -k import_zip
10 passed, 28 deselected
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card8.py -k zip
6 passed, 17 deselected
```
### نتیجه
- نصب model pack: فایل‌های manifest این مدل در ریشه zip یا زیر دقیقاً یک پوشه (مثلاً `microscopy/reader.onnx`)؛ بررسی size/sha256 (و قواعد `.gz`) قبل از قرار گرفتن در جای نهایی؛ در صورت کمبود فایل، پیش از استخراج `invalid_model`؛ memberهای `..` یا مسیر مطلق نادیده گرفته می‌شوند؛ member رمزگذاری‌شده رد می‌شود؛ سقف‌ها: 4096 فایل، 16 GiB مجموع، 8 GiB هر فایل.
- تست `test_bina_model_installed_from_zip_pack_then_ocr`: بسته zip از ۵ فایل مدل Bina (پوشه `microscopy/`) آپلود، مدل `complete: true` با لایسنس `CC BY-NC 4.0` و `commercial_use: false`، سپس OCR یک PNG بدون `model_dir` صریح موفق و شامل «این یک متن آزمایشی فارسی است.».
- PDF ده‌صفحه‌ای (`test_ocr_10page_pdf_reports_progress_per_page`): PDF ساخته‌شده با `pypdfium2` از تکرار ۵ باره نمونه دوصفحه‌ای؛ `meta.page_count == 10`، هر ۱۰ صفحه در `lines` با `page` ۱ تا ۱۰؛ ۱۰ رویداد `job://progress` با `page=1..10` و `page_count=10`؛ متن هر دو صفحه ۵ بار.
- لغو بین صفحات (`test_ocr_10page_pdf_cancel_keeps_previous_pages`): پس از صفحه ۲ درخواست cancel؛ وضعیت `cancelled`، صفحات تمام‌شده در `text` حفظ شدند، تعداد صفحات پردازش‌شده کمتر از ۱۰.
- محدودیت‌ها: فقط تصاویر PNG/JPEG/WebP/TIFF به هسته می‌روند؛ PDF در host با `pypdfium2` رندر می‌شود (`pdf_render_dpi` پیش‌فرض ۲۰۰، `max_pdf_pages` پیش‌فرض ۲۰۰).
- صفحه `/ocr` (E2E مرورگر در smoke test): نمایش تصویر با کادر خطوط، متن قابل ویرایش RTL، هشدار ثابت جدول‌ها/نمادها، دریافت متن.
---
## Card 16: Router و Pipelines
تاریخ: 2026-12-25. وضعیت: Completed.
Commit: `609be02` (host), `30254dc` (UI)
### فایل‌های ایجادشده/تغییرکرده
- `apps/server/avakit/infrastructure/pipeline_store.py` (سه preset پیش‌فرض: `denoise→stt`, `ocr→tts`, `stt→tts`؛ migration 3: جداول `settings` و `pipelines`)
- `apps/server/avkit/application/pipeline_runner.py` (`resolve_step_engine`, `_first_installed_engine`, `run_pipeline`, `start_pipeline_run`, `cancel_pipeline_run`)
- `apps/server/avakit/presentation/routers/pipelines.py`
- `apps/web/src/pages/PipelinesPage.tsx`, `components/SendToMenu.tsx`
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card17.py -k pipeline
7 passed
```
### نتیجه
- سه preset پیش‌فرض از manifest ساخته می‌شوند؛ CRUD و اعتبارسنجی؛ اجرای دو مرحله‌ای end-to-end (`test_pipeline_run_two_steps_stt_to_stt`)؛ خطای یک مرحله خروجی مراحل قبلی را حفظ می‌کند (`test_pipeline_failure_keeps_previous_artifacts`)؛ لغو بین مراحل؛ «ارسال به…» از Router بر اساس `accepts`.
- E2E مرورگر: صفحه `/pipelines` سه preset را نشان داد (`میکروفون → حذف نویز → گفتار به متن`, `تصویر/PDF → تشخیص متن → گفتار`, `گفتار به متن → تبدیل متن به گفتار`).
---
## Card 17: تنظیمات و پایداری
تاریخ: 2026-12-25. وضعیت: Completed.
Commits: `609be02` (host), `30254dc` (UI), و commit نهایی کارت ۱۸ (رفع باگ logs).
### فایل‌های ایجادشده/تغییرکرده
- `apps/server/avakit/infrastructure/settings_store.py` (`KNOWN_KEYS`, `defaults`, `validate_setting`, `public_values`, `public_schema`، reset/set_many)
- `apps/server/avakit/infrastructure/supervisor.py` (`unload_idle`, `running_engines`, `_engine_env` پاک‌سازی‌شده)
- `apps/server/avakit/application/job_runner.py` (`ConcurrencyLimiter` قابل تغییر در runtime، `_idle_unload_loop` با tick 0.25s، رویداد `engine://status` با `reason: "idle_unloaded"`)
- `apps/server/avakit/presentation/routers/settings.py` (`GET/PUT /api/settings`, `POST /api/settings/reset`, `GET /api/system/status`, `GET /api/logs`, `GET /api/logs/{name}`)
- `apps/web/src/pages/SettingsPage.tsx`, `hooks/useMicSettings.ts`
- `apps/server/tests/test_presentation/test_api_card17.py`
### ایراد پیدا شده و رفع شده در این کارت (نهایی)
- `read_log` در `presentation/routers/settings.py` از `DomainError` و `ErrorCode` استفاده می‌کرد ولی import آن‌ها نبود (ruff F821) → endpoint `/api/logs/{name}` برای نام نامعتبر/ناموجود با `NameError` و HTTP 500 شکست می‌خورد. import اضافه شد و تست‌های `test_logs_list_and_read`, `test_logs_read_errors`, `test_logs_requires_token` اضافه شدند.
### دستورها و خروجی واقعی
```
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card17.py
35 passed in 7.85s
$ apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_presentation/test_api_card17.py -k logs
3 passed, 32 deselected in 2.17s
```
### نتیجه
- unload هسته بیکار پس از ۵ دقیقه (پیش‌فرض `idle_unload_seconds=300`، `0` غیرفعال؛ در تست با مقدار ۱ ثانیه): فرآیند هسته متوقف می‌شود و job بعدی آن را خودکار اجرا می‌کند (`test_idle_unload_stops_engine_and_next_job_restarts`, `test_idle_unload_disabled_with_zero`, `test_idle_unload_not_while_busy`).
- خروجی واقعی smoke test مرورگر برای idle unload: تنظیم `idle_unload_seconds=1`، سپس `--- engines after idle wait: | running: []`، و job بعدی `status=done` و پروسه جدید `engine-pokka` ساخته شد.
- SIGTERM: با اجرای یک job سنگین pokka و `kill -TERM` به PID سرور: `engines before SIGTERM: 375481 .../engine-pokka`، `server exited after 2 polls`، `engines after SIGTERM:` خالی، `orphans: 0`، `INFO: Application shutdown complete.`، `Finished server process [367849]`. (تکرار در انتهای کارت ۱۸: `server exited after 2 polls`, `leftover uvicorn/engine procs:` خالی.)
- threads هر هسته از manifest (`params.threads`) از طریق `load` به هسته می‌رسد؛ مسیر مدل از `/models` یا `model_dir` صریح؛ لاگ‌ها در `<data_dir>/logs/engine-<id>.log`؛ تنظیمات میکروفون (device label، sample rate، language) در `/settings`.
- رفع‌شده در تست‌ها: concurrency دو job هم‌زمان روی یک هسته (`test_concurrent_jobs_on_same_engine_do_not_interleave`) که قبلاً با `RuntimeError: readexactly() called while another coroutine is already waiting` یکی را `internal` می‌کرد؛ حالا هر هسته یک `asyncio.Lock` دارد و هر دو job موفق‌اند.
---
## Card 18: اجرای محلی، مستندات و پذیرش
تاریخ: 2026-12-26. وضعیت: Completed.
### فایل‌های ایجادشده/تغییرکرده
- `crates/engine-sdk/src/cpu.rs` (جدید) و `crates/engine-sdk/src/runtime.rs`، `crates/engine-sdk/src/lib.rs`: بررسی CPU قبل از شروع حلقه پروتکل؛ روی x86_64 بدون AVX2 پیام خوانا روی stderr و خروج با کد 78؛ `AVAKIT_ALLOW_NO_AVX2=1` آن را دور می‌زند.
- `apps/server/avakit/infrastructure/supervisor.py`: `_new_log_tail` و پیام `engine_start_failed` شامل کد خروج و آخرین خط stderr هسته؛ `_recover_after_crash` (یک restart خودکار پس از crash، مطابق `docs/architecture.md` §۷).
- `apps/server/avakit/application/job_runner.py`: خطای `ENGINE_CRASHED` دوباره supervisor را kill نمی‌کند (هسته‌ای که خودکار restart شده زنده می‌ماند).
- `apps/server/avakit/domain/errors.py`: `EngineStartFailedError` دلیل (`reason`) را در `message` هم قرار می‌دهد تا UI آن را نشان دهد.
- `apps/server/avakit/presentation/routers/notices.py` (جدید) و `apps/server/avakit/main.py`: `GET /api/notices` و `GET /api/notices/file?path=...`.
- `apps/web/src/pages/NoticesPage.tsx`, `apps/web/src/api/notices.ts`, `apps/web/src/App.tsx`, `components/Layout.tsx`, `types/api.ts`: صفحه `/notices` در منو با نام «لایسنس‌ها».
- `tools/prepare-dpdfnet/{prepare_dpdfnet.py,requirements.txt,README.md}` (جدید): wrapper دور `fast-dpdfnet optimize --mode t1 --model <baseline.onnx> --output-dir <dir>`.
- `run.sh`: چاپ داده‌های واقعی داده و آدرس `http://localhost:<port>/#token=<token>` (و راهنمای مرورگر ویندوز روی WSL2).
- `README.md`, `docs/architecture.md`, `docs/structure.md`, `docs/add-engine.md`: به‌روزرسانی برای model pack، notices، CPU check، صفحه `/notices`، `accepts` اختیاری.
- تست‌های جدید: `apps/server/tests/test_presentation/test_api_acceptance.py`، `apps/server/tests/test_presentation/test_api_card15_ocr.py`، `apps/server/tests/test_presentation/test_api_card17.py` (logs)، `apps/server/tests/test_infrastructure/test_model_manager.py` (import_zip)، `apps/server/tests/test_presentation/test_api_card8.py` (zip endpoints)، `crates/engine-sdk/src/cpu.rs` (6 unit test).
### دستورها و خروجی واقعی
از ریشه `/home/amiram/multi_text`:
```
$ cargo fmt --check
fmt exit=0
$ cargo clippy --workspace --offline --all-targets -- -D warnings
clippy exit=0
$ cargo test --workspace --offline
test result: ok. 7 passed; 0 failed   (engine-protocol limits)
test result: ok. 7 passed; 0 failed   (engine-protocol malformed)
test result: ok. 4 passed; 0 failed   (engine-protocol manifest_tests)
test result: ok. 4 passed; 0 failed   (engine-protocol roundtrip)
test result: ok. 11 passed; 0 failed  (engine-sdk lib, شامل cpu::tests)
test result: ok. 13 passed; 0 failed  (engine-sdk echo_protocol)
test result: ok. 1 passed; 0 failed   (echo_conformance)
test result: ok. 42 passed; 0 failed  (fa-text)
test result: ok. 14 passed; 0 failed  (tinyasr vendored)
test result: ok. 1 passed; 0 failed  (doc-tests engine_sdk / tinyasr)
cargo test exit=0
$ apps/server/.venv/bin/python -m pytest -q
243 passed in 75.93s (0:01:15)
pytest exit=0
$ cd apps/web && npm run lint && npm run build
lint exit=0
dist/assets/index-CqDYRAuY.css                  24.51 kB │ gzip:   5.94 kB
dist/assets/index-TmRrqlMt.js                  360.47 kB │ gzip: 101.51 kB
✓ built in 237ms
build exit=0
```
اجرای تک‌تک فایل‌های تست پایتون (venv پروژه):
```
apps/server/tests/test_domain/test_layering.py: 3 passed in 0.13s
apps/server/tests/test_infrastructure/test_artifact_store.py: 15 passed in 0.73s
apps/server/tests/test_infrastructure/test_audio_io.py: 21 passed in 2.29s
apps/server/tests/test_infrastructure/test_engines_card2.py: 12 passed in 3.89s
apps/server/tests/test_infrastructure/test_engines_real.py: 14 passed in 15.86s
apps/server/tests/test_infrastructure/test_model_manager.py: 38 passed in 8.44s
apps/server/tests/test_infrastructure/test_protocol_client.py: 12 passed in 0.07s
apps/server/tests/test_infrastructure/test_supervisor.py: 15 passed in 2.82s
apps/server/tests/test_presentation/test_api.py: 14 passed in 3.75s
apps/server/tests/test_presentation/test_api_acceptance.py: 8 passed in 1.63s
apps/server/tests/test_presentation/test_api_card13.py: 4 passed in 1.07s
apps/server/tests/test_presentation/test_api_card15_ocr.py: 3 passed in 9.41s
apps/server/tests/test_presentation/test_api_card17.py: 35 passed in 7.85s
apps/server/tests/test_presentation/test_api_card2.py: 6 passed in 5.49s
apps/server/tests/test_presentation/test_api_card7.py: 14 passed in 2.30s
apps/server/tests/test_presentation/test_api_card8.py: 23 passed in 13.37s
apps/server/tests/test_presentation/test_ws_mic.py: 6 passed in 1.61s
```
اجرای واقعی `run.sh` (smoke test این مرحله، `AVAKIT_DATA_DIR=/tmp/avakit_final_smoke AVAKIT_PORT=8797`):
```
avakit host: http://localhost:8797
API token:   smoke-final-123
data dir:    /tmp/avakit_final_smoke/avakit
Open:         http://localhost:8797/#token=smoke-final-123
In a browser on Windows use http://localhost:8797/#token=smoke-final-123 (WSL2 forwards localhost).
Press Ctrl+C to stop.
health=200
notices_no_token=403
has_notices True components 16 pypdfium2 True 5.16.0 files 37
first tinyasr (vendored from VoxaLocal commit `8d642644`, based on | GPL-3.0-or-later
LICENSES/Apache-2.0.txt 11358 '\n                                 Apache License\n '
spa_notices=200
['engine-echo.log']
{"name": "engine-echo.log", "tail": 5, "lines": ["hello log line"], "total_lines": 1}
server exited after 2 polls
leftover uvicorn/engine procs:
```
اجرای واقعی `tools/prepare-dpdfnet/prepare_dpdfnet.py`:
```
$ python3 tools/prepare-dpdfnet/prepare_dpdfnet.py --model ~/avakit-data/models/dpdfnet/dpdfnet_baseline.onnx --fast-dpdfnet ~/fast-dpdfnet/.venv/bin/fast-dpdfnet --output-dir /tmp/dpdfnet-t1 --dry-run
+ /home/amiram/fast-dpdfnet/.venv/bin/fast-dpdfnet optimize --mode t1 --model /home/amiram/avakit-data/models/dpdfnet/dpdfnet_baseline.onnx --output-dir /tmp/dpdfnet-t1
dry exit=0
$ python3 tools/prepare-dpdfnet/prepare_dpdfnet.py --model /tmp/nope.onnx --fast-dpdfnet ~/fast-dpdfnet/.venv/bin/fast-dpdfnet
error: model file not found: /tmp/nope.onnx
Provide --model /path/to/dpdfnet_baseline.onnx (this script never downloads models).
missing exit=2
$ python3 tools/prepare-dpdfnet/prepare_dpdfnet.py --model ~/avakit-data/models/dpdfnet/dpdfnet_baseline.onnx --fast-dpdfnet ~/fast-dpdfnet/.venv/bin/fast-dpdfnet --output-dir /tmp/dpdfnet-t1
  File "/home/amiram/fast-dpdfnet/.venv/lib/python3.12/site-packages/fast_dpdfnet/graph_opt.py", line 371, in optimize_t1_onnx
    import onnx
ModuleNotFoundError: No module named 'onnx'
error: fast-dpdfnet exited with code 1
exit=1
```
### نتیجه
- اجرای واقعی `fast-dpdfnet optimize` انجام نشد چون پکیج `onnx` در هیچ‌کدام از venvهای محلی نصب نیست (دریافت آن نیاز به اجازه شما دارد؛ در `tools/prepare-dpdfnet/requirements.txt` ثبت شده). `--dry-run` و بررسی‌های ورودی تست شدند و خود wrapper صحیح است.
- بررسی CPU: در این سیستم CPU دارای AVX2 است، بنابراین شاخه «بدون AVX2» با ۶ تست واحد Rust (`crates/engine-sdk/src/cpu.rs`) بررسی شد؛ مسیر «خروج با کد 78 + پیام stderr → خطای خوانا در job» با تست `test_engine_start_failure_shows_readable_reason_in_job_error` و `test_engine_cpu_check_exits_with_readable_error` بررسی شد. شبیه‌سازی CPU بدون AVX2 با qemu در این محیط ممکن نبود (qemu نصب نیست).
- notices داخل برنامه: صفحه `/notices` فهرست ۱۶ جزء `LICENSE_NOTICES.md` (شامل Bina با CC BY-NC 4.0) و ۳۷ فایل لایسنس pypdfium2/PDFium (`LICENSES/*`, `BUILD_LICENSES/*`) را نشان می‌دهد و هر فایل را می‌توان باز کرد؛ فایل‌ها از بسته نصب‌شده `pypdfium2` خوانده می‌شوند و در git کپی نمی‌شوند.
- crash هسته: `test_killed_idle_engine_is_restarted_by_next_job` (هسته kill شوند، سرور/API پاسخ می‌دهند، job بعدی روی پروسه جدید موفق)، `test_engine_crash_mid_job_errors_job_restarts_once_and_server_stays_up` (job با `engine_crashed` خطا می‌خورد، supervisor یک بار restart می‌کند، job بعدی موفق)، `test_crash_is_detected` در `test_supervisor.py`.
- افزودن هسته با کپی پوشه: `test_copying_engine_folder_adds_engine_without_restart` (کپی پوشه echo در `data/engines/echo`، `POST /api/engines/scan`، اجرای job روی `echo`).
- مسیر با حروف فارسی و فاصله: `test_persian_path_with_spaces` (فایل WAV در `tmp/پوشه تست با فاصله/صدای آزمایشی.wav` پردازش شد؛ متن فارسی با نیم‌فاصله ذخیره شد).
### موارد باقی‌مانده / انجام‌نشده (صادقانه)
- تأیید شنیداری کیفیت TTS توسط کاربر، و تست میکروفون واقعی مرورگر با اجازه کاربر (در این محیط میکروفون سخت‌افزاری وجود ندارد؛ اتصال WebSocket `/ws/mic` با تست‌های pytest و PCM مصنوعی تأیید شد).
- اجرای واقعی `fast-dpdfnet optimize --mode t1` نیازمند نصب پکیج `onnx` (و در صورت لزوم `onnxscript`) است که بدون اجازه کاربر انجام نشد.
- تأیید CI روی GitHub (`ubuntu-latest`) انجام نشد چون remote این محیط به اینترنت دسترسی ندارد؛ همان دستورهای CI محلی اجرا شدند.
- تست روی CPU واقعی بدون AVX2 انجام نشد (qemu نصب نیست).
- مرورگر واقعی ویندوز روی `localhost` (WSL2 port forwarding) در این محیط انجام نشد؛ UI در Firefox محلی روی `localhost:8799` تست شد.
- فایل‌های `docs.zip` (حذف‌شده در git status، مال کاربر)، `AVAKIT_REPAIR_MISSION.md` و `multi_text.zip` توسط تأمین‌کننده تغییر نکرده‌اند.

---

## مرحله بازبینی و رفع اشکالات (بدون اجرای دستورها در این محیط)

مرجع کامل: `docs/review.md` (بخش ۹ فهرست تک‌تک اصلاحات). خلاصه:

- **P0 (هنگ‌ها) در `infrastructure/supervisor.py`:** تکه‌بندی `audio_in` به فریم‌های ≤۱۰۰ms و تقسیم `text_in` بزرگ‌تر از ۸MB روی مرز کاراکتر؛ رساندن خطای تسک ارسال ورودی به حلقه خواندن (بستن هسته و پایانی‌کردن job به‌جای هنگ)؛ محاسبه مهلت cancel بعد از ارسال `cancel` و اعمال آن روی `asyncio.wait`؛ بیدارشدن با `cancel_event` حتی وقتی هسته ساکت است؛ پشتیبانی `timeout<=0` در `recv`.
- **P1:** افزودن `pypdfium2==5.16.0` و `Pillow` به `requirements.txt` (+ خطای خوانا در نبود Pillow)؛ کش تأیید فایل مدل (`size, mtime_ns, sha256`) و invalidate صریح؛ نرخ میکروفون از manifest هسته در `/ws/mic` (حذف تنظیم بی‌اثر `mic_sample_rate`)؛ اصلاح CI (حذف `${{ env.HOME }}`، نصب Rust و build هسته echo در job پایتون، تست‌های خودکفای صوت/PDF)؛ چک cancel قبل از acquire/load؛ اتمیک‌کردن `load` در dpdfnet + برگرداندن state در runtime و پاک‌کردن model_id در host پس از خطای load؛ رفع گیرکردن UI میکروفون در فاز `connecting`؛ اعمال `mic_language`.
- **P2/P3:** اولویت هسته دارای مدل نصب‌شده در pipeline؛ حذف گزینه `reader.int8.onnx` از manifest باینا؛ حذف fallback مدل اشتباه در tinyasr/dpdfnet؛ پیام `Cancel` جدا در tinyasr؛ پاس‌دادن `AVAKIT_ALLOW_NO_AVX2`؛ ذخیره artifact در thread و `array('f')` برای `audio_out`؛ حذف تنظیمات بی‌اثر `preview_audio_rate`/`log_level`؛ سقف ۲۰۰ job و ۵۰ pipeline run در حافظه؛ پاک‌سازی uploadهای قدیمی و نگه‌داشتن نام اصلی؛ state `partial` برای مدل ناقص؛ Origin بدون ۵۰۰ برای پورت نامعتبر و مجاز برای loopback؛ بافر رویدادهای زودرس job؛ فیلتر LibraryPicker؛ حذف progress fraction>1؛ خواندن tail لاگ؛ سقف mic بر اساس نرخ؛ `dir="auto"` در OCR؛ نرخ واقعی Waveform؛ حذف کد تکراری WAV.
- **تست‌های جدید:** `test_audio_longer_than_8mb_payload_is_chunked`، `test_text_payload_chunks_split_large_text_on_char_boundaries`، `test_cancel_timeout_when_engine_ignores_cancel` (test_supervisor.py)، `test_mic_negotiates_engine_rate` (test_ws_mic.py).
- **اجرانشده:** این محیط شل/ترمینال ندارد؛ `cargo fmt --check`، `cargo clippy --workspace -- -D warnings`، `cargo test --workspace`، `python3 -m pytest` و `npm run lint && npm run build` اجرا نشده‌اند و باید روی سیستم Linux/WSL اجرا و خروجی واقعی اینجا ثبت شود. `apps/web/package-lock.json` هم هنوز با `npm install` تولید نشده است.

---

## دور دوم: باقی‌مانده‌های بازبینی

مرجع: `docs/review.md` بخش ۱۰. خلاصه:

- **M6 تکمیلی:** `decode_audio_to_f32` مستقیم `array('f')` برمی‌گرداند (بدون کپی/لیست float)، نوشتن upload در `asyncio.to_thread`، `model_status`/`import_file`/`import_zip` در endpointهای مدل و `download_model` در thread، و `_download_one` از کش تأیید استفاده می‌کند.
- **L12:** حذف `ffprobe_duration` و پارامتر `tmp_dir` از `prepare_single_inputs` (ffprobe دیگر لازم نیست).
- **L5 (fa-text):** افزودن `time_to_words` (`12:30` → «دوازده و سی دقیقه») و اصلاح `units_to_words` برای دست‌نزدن به فاصله‌های نامربوط؛ تست‌های جدید در `crates/fa-text`.
- **M14 تکمیلی:** اسکریپت `install-engines.sh` (build و نصب هسته‌ها در data dir host)، ارجاع در README، اصلاح دستور `npm` در AGENTS.md. (اجرای `chmod +x install-engines.sh` پس از checkout لازم است چون این محیط امکان تعیین mode فایل جدید را ندارد؛ `bash install-engines.sh` هم کار می‌کند.)
- **مستندات:** بازنویسی `docs/protocol.md §۵.۱` مطابق پیاده‌سازی asyncio و اصلاح جدول §۷.
- **اجرانشده:** همچنان بدون شل؛ دستورهای تأیید اجرا نشده‌اند. `package-lock.json`، تأیید شنیداری TTS/میکروفون واقعی و تست هسته‌های واقعی در CI باقی مانده‌اند.



---

## افزودن ساده مدل (هاگینگ‌فیس / ZIP)

- **ثبت مدل‌های سفارشی:** جدول `installed_models` (migration 4) و `ModelManager.models_for/registered_specs/register_installed/delete_installed_model`؛ `find_model`، `engine_models`، `/api/models` و `/api/engines` مدل‌های manifest و مدل‌های نصب‌شده را با هم برمی‌گردانند (فیلدهای `source`/`source_url`/`custom`). `ModelSpec`/`ModelFile` فیلدهای `source`/`source_url`/`revision`/`custom`/`git_sha1` گرفتند؛ `crates/engine-protocol` هم `git_sha1` اختیاری را می‌پذیرد.
- **کلاینت هاگینگ‌فیس:** `infrastructure/huggingface.py` (`parse_hf_url`, `resolve_revision`, `preview`, `suggest_model_id`)؛ پین به commit، فهرست tree بازگشتی، LFS → sha256 و غیر-LFS → git blob sha1، URLهای `resolve/<commit>/<path>`؛ `Settings.hf_endpoint` (`AVAKIT_HF_ENDPOINT`).
- **API جدید:** `POST /api/models/hf/preview`، `POST /api/models/hf/install` (`?wait=true`)، `POST /api/models/install-zip`، `POST /api/models/install-zip-upload`، `DELETE /api/models/{engine_id}/{model_id}`؛ `POST .../download` برای مدل‌های سفارشی HF هم کار می‌کند (ادامه/تلاش مجدد). `MODEL_NOT_FOUND` در پاسخ HTTP → 404.
- **ZIP ساده:** `install_zip_model` — zip محتویات پوشه مدل (ریشه یا یک پوشه بالایی)، `model.json` اختیاری (`id`/`name`/`engine`/`license`/`commercial_use`)، محاسبه sha256 هنگام استخراج، رد فایل‌های مخفی/`__MACOSX`/`..`، همان سقف‌های model pack.
- **مدل رسمی pokka-q8:** `engines/pokka/engine.json` مدل `pokka-q8` را با ۵۴ فایل (commit `b446ce…`) اضافه کرد تا با یک کلیک در `/models` دانلود شود (پیش‌فرض همچنان `pokka-mini-q8`).
- **UI:** بازنویسی `ModelsPage.tsx` با کارت «افزودن مدل» (تب هاگینگ‌فیس: بررسی → نمایش commit/پوشه/حجم → انتخاب هسته و شناسه مدل → «دانلود و نصب»؛ تب ZIP: فایل یا مسیر + هسته + شناسه مدل → «نصب»)؛ کارت مدل‌ها فشرده شد (فهرست فایل‌ها و ورود دستی داخل `<details>`)، دکمه «حذف مدل» برای مدل‌های سفارشی؛ `api/models.ts` و `types/api.ts` به‌روزرسانی شدند.
- **تست‌های جدید:** `tests/test_infrastructure/test_huggingface.py` (parse/resolve/preview با MockTransport)، `tests/test_presentation/test_api_custom_models.py` (پیش‌نمایش، نصب HF کامل/resume/تلاش مجدد/خطای hash/برخورد شناسه/حذف/job با مدل سفارشی، نصب ZIP از مسیر و آپلود، رد ورودی‌های ناامن/zip خراب؛ سرور جعلی HF محلی).
- **مستندات:** README، `docs/add-engine.md`، `docs/architecture.md` (§۱۱) و `docs/deps.lock.md` به‌روزرسانی شدند.
- **اجرانشده:** همچنان بدون شل؛ `cargo fmt/clippy/test`، `pytest` و `npm run lint && npm run build` در این محیط اجرا نشده‌اند. دانلود واقعی ۴۹۷MB pokka-q8 از هاگینگ‌فیس هم نیازمند اجرا روی سیستم کاربر است (تست‌ها با سرور جعلی تأیید می‌شوند).


---

## گروه‌بندی مدل‌ها بر اساس بخش و نوع استفاده

- **نوع استفاده:** `commercial_use` در `/api/models` و `/api/engines` (true = قابل استفاده تجاری، false = فقط غیرتجاری، null = نامشخص) مبنای نمایش و گروه‌بندی است. در `infrastructure/huggingface.py` تابع `commercial_use_for_license` اضافه شد: `cc-by-nc*` → غیرتجاری، مجوزهای آزاد شناخته‌شده (apache-2.0، mit، bsds، cc0/cc-by، gpl/lgpl/agpl، mpl، isc، zlib، unlicense) → تجاری، بقیه → نامشخص؛ `HfPreview.commercial_use` در preview برمی‌گردد و در `install_hf` ثبت می‌شود.
- **ویرایش نوع استفاده مدل‌های سفارشی:** `PATCH /api/models/{engine_id}/{model_id}` (`UpdateModelRequest`: `commercial_use`/`license`؛ فقط فیلدهای فرستاده‌شده) → `ModelManager.update_installed_metadata`؛ فقط مدل‌های سفارشی (مدل manifest → 400).
- **UI صفحه `/models`:** گروه‌بندی دو سطحی — اول بر اساس بخش (تبدیل گفتار به متن، تبدیل متن به گفتار، حذف نویز، تشخیص متن تصویر) با سرتیتر و شمارش، و داخل هر بخش بر اساس نوع استفاده (قابل استفاده تجاری / فقط غیرتجاری / نامشخص) با برچسب رنگی؛ فیلتر نوع استفاده با شمارش؛ برچسب نوع استفاده و منبع روی هر کارت؛ برای مدل‌های سفارشی انتخابگر نوع استفاده روی کارت؛ انتخابگر هسته در فرم‌های افزودن مدل با `<optgroup>` بر اساس بخش؛ نمایش نوع استفاده در preview هاگینگ‌فیس. انتخابگر مدل در صفحه‌های بخش (`EngineSelect`) نوع استفاده هر مدل را نشان می‌دهد و `ModelWarning` هشدار غیرتجاری/نامشخص را نمایش می‌دهد؛ جدول هسته‌ها در صفحه اصلی هم نوع استفاده مدل‌ها را خلاصه نشان می‌دهد.
- **تست‌ها:** تست‌های `commercial_use_for_license` و preview (`test_huggingface.py`)؛ تست نصب HF با لایسنس غیرتجاری، بررسی `commercial_use` در preview/نصب و تست PATCH (تغییر نوع استفاده/لایسنس، مدل ناشناخته، مدل manifest) در `test_api_custom_models.py`.
- **مستندات:** README، `docs/add-engine.md` و `docs/architecture.md` به‌روزرسانی شدند.
- **اجرانشده:** همچنان بدون شل؛ `cargo fmt/clippy/test`، `pytest` و `npm run lint && npm run build` در این محیط اجرا نشده‌اند.


### چهار دسته ثابت مدل‌ها

- نام چهار دسته در `apps/web/src/lib/format.ts` (`KIND_LABELS`) به‌صورت ثابت: «صدا به متن» (`stt`)، «متن به صدا» (`tts`)، «نویز کنسلینگ» (`denoise`) و «تصویر به متن» (`ocr`). همین نام‌ها در ناوبری (`Layout.tsx`)، عنوان صفحه‌ها، `NoEngineNotice` صفحه‌های STT/TTS/Denoise/OCR، جدول و کارت‌های صفحه اصلی، انتخابگر بخش/هسته در فرم افزودن مدل و سرتیتر دسته‌ها در `/models` استفاده می‌شوند.
- صفحه `/models` همیشه هر چهار دسته را به همین ترتیب نشان می‌دهد (حتی اگر در دسته‌ای مدلی ثبت نشده باشد، پیام «مدلی در این دسته ثبت نشده است» نمایش داده می‌شود) و داخل هر دسته زیرگروه‌های نوع استفاده (تجاری/غیرتجاری/نامشخص) قرار دارند.
- تست/اجرا: همچنان بدون شل؛ `npm run lint && npm run build` و `pytest` در این محیط اجرا نشده‌اند.

---

## پارامترهای کامل هسته‌ها و بخش «تنظیمات بیشتر»

- **اسکیمای پارامتر:** `crates/engine-protocol/src/manifest.rs` (`EngineParam`) فیلدهای اختیاری `label`، `advanced` (پیش‌فرض `false`) و `choices_from` (`ParamChoicesFrom`) گرفت؛ `apps/web/src/types/api.ts` (`ParamSchema`) هم به‌روز شد. تست‌های `parses_param_label_and_advanced` و `parses_param_choices_from` در `crates/engine-protocol/tests/manifest_tests.rs`.
- **UI:** `apps/web/src/components/ParamForm.tsx` پارامترهای `advanced` را داخل `<details>` با عنوان «تنظیمات بیشتر» (به‌همراه شمارش) نشان می‌دهد، `description` را به‌عنوان راهنمای زیر هر فیلد نمایش می‌دهد و `paramLabel` ابتدا `schema.label` را ترجیح می‌دهد؛ `apps/web/src/lib/params.ts` برچسب‌های جایگزین پارامترهای جدید را دارد. پارامتر `voice` pokka با `choices_from` فهرست صداهای موجود در مدل انتخاب‌شده را از نام فایل‌های مدل (`voices/presets/*.safetensors`) به‌صورت چیپ/`datalist` نشان می‌دهد (صفحه‌های STT/TTS/Denoise/OCR نام فایل‌های مدل را به `ParamForm` می‌دهند).
- **pokka (TTS):** همه فیلدهای `GenParams` به هسته و manifest اضافه شدند: `language`، `voice` (شناسه presets یا کد زبان؛ پیش‌فرض `fa`)، `voice_variety`، `voice_clone`/`voice_consent`، `normalize`، `temp`، `seed` و پارامترهای تخصصی `threads`، `q8_flow` (کوانتایز flow در `load`)، `eos_threshold`، `steps_after_eos`، `min_steps_before_eos`، `max_steps`، `chunk_frames` با اعتبارسنجی بازه در `engines/pokka/src/main.rs`؛ `q8_flow` و `voice_variety` در `meta` نتیجه هم می‌آیند.
- **tinyasr (STT):** `decode_rtf` (پیش‌فرض 0.1، بازه 0.01..1.0) به `Options` هسته و manifest اضافه شد؛ `threads` و `decode_rtf` در «تنظیمات بیشتر».
- **dpdfnet (Denoise):** برچسب/توضیح فارسی برای `mode`، `attenuation_limit_db` و `threads` (تخصصی).
- **bina (OCR):** پارامتر `parallel` (اجرای موازی دو مسیر تشخیصگر، پیش‌فرض true با fallback متغیر محیطی `BINA_SEQUENTIAL`) به هسته و manifest اضافه شد؛ `threads`، `parallel` و `reader` در «تنظیمات بیشتر».
- **مستندات:** `docs/add-engine.md`، `docs/architecture.md` و `docs/structure.md` برای فیلدهای `label`/`description`/`advanced` به‌روزرسانی شدند.
- **اجرانشده:** همچنان بدون شل؛ `cargo fmt --check`، `cargo clippy --workspace -- -D warnings`، `cargo test --workspace`، `python3 -m pytest` و `cd apps/web && npm run lint && npm run build` در این محیط اجرا نشده‌اند.

---

## دارک مود و لایت مود با انیمیشن نرم

- **وضعیت تم:** `apps/web/src/hooks/useTheme.ts` تم را با `localStorage` (`avakit-theme`) ذخیره می‌کند، پیش‌فرض را از `prefers-color-scheme` می‌گیرد و تا وقتی کاربر انتخاب نکرده تغییر تم سیستم را دنبال می‌کند. اسکریپت کوچک در `apps/web/index.html` کلاس `dark` را پیش از اولین رندر اعمال می‌کند تا پرش رنگ دیده نشود.
- **پالت:** در `apps/web/src/index.css` متغیرهای پالت Tailwind در `.dark` بازنویسی شده‌اند (سطوح تیره، متن روشن، تینت‌های رنگی تیره) به‌همراه چند قاعدهٔ خاص برای `bg-white`، `bg-white/70`، `bg-slate-800`، `hover:bg-slate-700`، `bg-slate-900`، `text-slate-900`، `text-slate-100`، `border-slate-800`/`ring-slate-800` و کنترل‌های فرم؛ بنابراین همهٔ صفحه‌ها و کامپوننت‌ها بدون تکرار `dark:` پوشش داده می‌شوند و `color-scheme` کنترل‌های بومی هم تیره می‌شود.
- **انیمیشن:** هنگام تغییر تم، کلاس موقت `theme-transition` حدود ۳۶۰ms روی `<html>` قرار می‌گیرد و رنگ پس‌زمینه/متن/حاشیه/سایه‌ها با transition نرم عوض می‌شوند؛ `prefers-reduced-motion` رعایت می‌شود. دکمهٔ تغییر تم در هدر `apps/web/src/components/Layout.tsx` با آیکون خورشید/ماه و چرخش و محوشدن نرم است.
- **Waveform:** رنگ‌های canvas از متغیرهای CSS تم (`--wave-bg` و `--wave-line`) خوانده می‌شوند و با تغییر تم دوباره رسم می‌شود.
- **اجرانشده:** همچنان بدون شل؛ `cd apps/web && npm run lint && npm run build` و سایر دستورهای تأیید در این محیط اجرا نشده‌اند.