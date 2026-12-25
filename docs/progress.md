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
