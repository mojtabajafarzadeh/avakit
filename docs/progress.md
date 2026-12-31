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
     Running tests/echo_conformance.rs
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 2.58s
     Running tests/limits.rs
test result: ok. 7 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
     Running tests/malformed.rs
test result: ok. 7 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
     Running tests/manifest_tests.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
     Running tests/roundtrip.rs
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
     Running unittests src/lib.rs (engine-sdk)
test result: ok. 11 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.05s
     Running tests/echo_protocol.rs
test result: ok. 13 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 2.06s
     Running unittests src/lib.rs (fa-text)
test result: ok. 44 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
     Running unittests src/lib.rs (tinyasr)
test result: ok. 14 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 1.67s
   Doc-tests engine_sdk
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
   Doc-tests tinyasr
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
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

---

## رفع اشکال دانلود مدل (پیشرفت درصد، پیام خطا، retry، مدل pokka-q8)
تاریخ: 2026-12-26.
### ایرادهای پیدا شده و رفع شده
- **باگ manifest:** در `engines/pokka/engine.json` (commit `7039638`) هش `frontend-pin.json` برای `pokka-q8` جابه‌جا تایپ شده بود:
  `...c03d2e3b...` به‌جای `...c02d3e2b...`.
دانلود ۴۶۴MB مدل را تمام کرد ولی بعد از آن با `sha256 ... != expected ...` شکست می‌خورد و مدل نصب نمی‌شد.
هش واقعی فایل از Hugging Face و نسخه mini (`a3079a793bba5eaf3c02d3e2b0283503d0d7a0dc83861bd37286e7e7d1cd40b1`، 22034 بایت) تأیید شد و در هر دو مدل `pokka-mini-q8` و `pokka-q8` اصلاح شد.
- **نمایش درصد دانلود:** UI (`ModelsPage.tsx`) درصد را فقط از `state.downloaded_bytes` حساب می‌کرد که در `download_model` فقط بین فایل‌ها به‌روز می‌شد (در حین دانلود فایل ۴۸۶MB صفر می‌ماند) و درصد همیشه ۰٪ بود.
اصلاح‌ها:
  - `ModelManager._download_one` با `on_progress` و `_progress_reporter` مقدار `model_state.downloaded_bytes` را در حین stream هر ۴MiB یا ۰٫۲۵ ثانیه به‌روز می‌کند (به‌روزرسانی throttled، پیوسته و صعودی).
- `read` با `aiter_bytes()` بدون `chunk_size` انجام می‌شود تا در قطع ناگهانی اتصال، همه بایت‌های Received در فایل `.part` بمانند و از همان‌جا ادامه شود.
  - UI مقدار `downloaded_bytes + sum(partial_bytes)` را نشان می‌دهد و درصد یک رقم اعشار (مثلاً `120 MB از 474.2 MB (25.3%)`).
- **پیام خطای خالی:** `str(httpx.ReadTimeout(''))` خالی است؛ `ModelManager.describe_http_error` نام کلاس exception را هم اضافه می‌کند (`download of \`model.safetensors\` failed after 3 attempts: ReadTimeout`).
- **بدون retry:** `_download_one` روی `httpx.TransportError` تا `download_attempts` (پیش‌فرض ۳) بار با فاصله تلاش می‌کند و از `.part` با HTTP Range ادامه می‌دهد.
- **state کهنه:** `get_state` اگر `state == downloading` ولی مدل در حال اجرا در `_active` نباشد (مثلاً بعد از restart سرور) `idle` برمی‌گرداند؛ `state_for` اگر همه فایل‌ها verified باشند `installed` گزارش می‌کند.
- **باگ مسابقه‌ای وضعیت job:** در `run_job_task` وضعیت `done` قبل از `_save_artifacts` ست می‌شد (commit `2e3ce39`) و کلاینت با دیدن `done` هنوز `artifact_id=None` می‌دید؛ حالا `done` بعد از ذخیره artifact ست می‌شود.
تست‌های ناپایدار `test_download_background_then_poll`، `test_ocr_job_stores_text_artifact` و `test_denoise_job_stores_audio_artifact_and_can_resend` رفع شدند.
- **متن partial در OCR چندصفحه‌ای:** با cancel بین صفحات، خط `partial_committed = last_res.get("committed", ...)` متن صفحات قبلی را با رشته خالی پاک می‌کرد؛ حالا برای `page_count > 1` مقدار `"\n\n".join(page_texts)` است.
- **`_kill_group` هیچ‌وقت اجرا نمی‌شد:** `_close` اول `ep.closed = True` می‌گذاشت و `_kill_group` روی `ep.closed` برمی‌گشت؛ بنابراین `Supervisor.kill()` پروسه را نمی‌کشت و transport باز می‌ماند (هشدار `BaseSubprocessTransport.__del__: Event loop is closed`).
`ep.closed` از شرط `_kill_group` حذف شد، stdin در `_close` بسته می‌شود، و تست `test_kill_terminates_engine_process` اضافه شد.
- **Rust:** `cargo fmt` روی `crates/fa-text/src/lib.rs` (let-chain در `replace_unit`)؛ `engines/dpdfnet/src/main.rs` (`let new_rate = self.sample_rate;` بلااستفاده → `let new_rate: i32;`) تا `cargo clippy -D warnings` سبز شود.
- **تست‌های به‌روزرسانی‌شده:** stub سرور HF در `test_huggingface.py` و `test_api_custom_models.py` حالا برای `/revision/<rev>` هم `cardData.license` برمی‌گرداند (HF واقعی هم همین را برمی‌گرداند، بررسی‌شده با `GET https://huggingface.co/api/models/bgub/pokka/revision/main`)؛ `test_api_card13.py` تعداد فریم صوتی ۱ ثانیه @24kHz را ۱۰ فریم ۱۰۰ms (طبق chunking supervisor در `2e3ce39`) انتظار دارد.
- **تست‌های جدید:** `test_download_retries_after_connection_drop_and_resumes`، `test_download_error_message_is_readable_after_all_attempts`، `test_describe_http_error_includes_class_name`، `test_download_progress_updates_during_large_file`، `test_stale_downloading_state_reported_as_idle_when_not_active`، `test_kill_terminates_engine_process`.
### دستورها و خروجی واقعی (از ریشه `/home/amiram/multi_text`)
```
$ cargo fmt --check
fmt exit=0
$ cargo clippy --workspace --offline --all-targets -- -D warnings
Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.20s
clippy exit=0
$ cargo test --workspace --offline
test result: ok.
1 passed; 0 failed  (echo_conformance, engine-sdk doc-tests)
test result: ok.
7 passed; 0 failed  (engine-protocol limits)
test result: ok.
7 passed; 0 failed  (engine-protocol malformed)
test result: ok.
4 passed; 0 failed  (engine-protocol manifest_tests)
test result: ok.
4 passed; 0 failed  (engine-protocol roundtrip)
test result: ok.
11 passed; 0 failed (engine-sdk lib، شامل cpu::tests)
test result: ok.
13 passed; 0 failed (engine-sdk echo_protocol)
test result: ok.
44 passed; 0 failed (fa-text)
test result: ok.
14 passed; 0 failed (tinyasr)
test result: ok.
1 passed; 0 failed  (tinyasr doc-tests)
cargo test exit=0
$ apps/server/.venv/bin/python -m pytest -q -W error::pytest.PytestUnraisableExceptionWarning
279 passed in 101.74s (0:01:41)
pytest exit=0
$ cd apps/web && npm run lint && npm run build
lint exit=0
dist/assets/index-BVx5PXPl.js                  371.67 kB │ gzip: 103.89 kB
✓ built in 316ms
build exit=0
```
دانلود واقعی `pokka-q8` از طریق API سرور در حال اجرا (پس از اصلاح manifest):
- `POST /api/models/pokka/pokka-q8/download` از `.part` موجود (۴۲۲٬۳۱۳٬۹۸۴ بایت) ادامه داد؛
- نتیجه: `complete True installed True active False`, `state: {"state": "installed", "total_bytes": 497210545, "downloaded_bytes": 497210545, "error": None}`, `verified 54 of 54`;
- اجرای واقعی TTS روی مدل جدید: `status=done pokka-q8 24000 103680 None None e4528966ae344ee1bdcf8386b826ad39` (result meta: `bundle=/home/amiram/.local/share/avakit/models/pokka/pokka-q8`, `samples=103680`, `voice=fa`).

---
## رفع خطای CI: cargo test --workspace و نبود engine-echo
تاریخ: 2026-12-26.
### علت
- در GitHub Actions (job «Rust (fmt, clippy, test)»، مرحله `cargo test --workspace`) همه ۱۳ تست `echo_protocol` با `spawn engine-echo: Os { code: 2, kind: NotFound }` شکست می‌خوردند.
- تست `crates/engine-sdk/tests/echo_protocol.rs` از `target/debug/engine-echo` اجرا می‌کرد، ولی پکیج `engine-sdk` باینری `engine-echo` را ندارد و هیچ crateی به آن dependency ندارد؛ پس `cargo test --workspace` روی target خالی آن باینری را build نمی‌کرد و `CARGO_BIN_EXE_engine-echo` هم ست نمی‌شد. محلی این فایل از قبل موجود بود (از `cargo build -p engine-echo` در pytest), بنابراین خطا دیده نمی‌شد.
- در همان run با target خالی، تست `engine-conformance` هم چون `target/debug/engine-echo` را پیدا نکرد، خودش را skip کرد و green شد.
### رفع
- فایل به `engines/echo/tests/echo_protocol.rs` منتقل شد (پکیجی که خودش باینری `engine-echo` را دارد). Cargo برای تست‌های integration پکیج خودش، باینری را می‌سازد و `CARGO_BIN_EXE_engine-echo` را تنظیم می‌کند.
- `echo_bin()` در تست ابتدا `CARGO_BIN_EXE_engine-echo` را استفاده می‌کند و fallback به `<root>/target/debug/engine-echo` را فقط برای اجرای دستی نگه داشته است.
- `docs/structure.md` به‌روزرسانی شد.
### تأیید
- با target کاملاً خالی (`CARGO_TARGET_DIR=/tmp/avakit-citest4 cargo test --workspace --offline`): exit 0، `engine-echo` (`tests/echo_protocol.rs`) 13 passed، `echo_conformance` 1 passed، `engine-sdk` lib 11 passed، `engine-protocol` 7+7+6+4، `fa-text` 44، `tinyasr` 14.
- `cargo test --offline -p engine-echo`: exit 0 (13 passed).
- `cargo test --offline -p engine-sdk`: exit 0 (11 passed + doctest 1).

---

## رفع باگ‌های بازبینی دوم
تاریخ: 2026-12-27. بازبینی ایستای کد (بدون شل؛ هیچ تستی اجرا نشد) و رفع ۱۶ مورد:

- **engine-sdk (`crates/engine-sdk/src/runtime.rs`):** هر `error` با `job_id` پایانی یکتای job است (مطابق `docs/protocol.md` §۴ و مستند `Engine` trait)؛ حالا در شاخهٔ `Err` هر callback (حتی غیر `end` و غیر `fatal`) و در `Input::ProtocolError` هنگام job فعال، `clear_cancel` و `job = None` انجام می‌شود و job بسته می‌شود (قبلاً job باز می‌ماند و `start` بعدی `busy` می‌گرفت). `cancelled_job` هم برای job خطاداده ست می‌شود تا ورودی‌های باقی‌ماندهٔ همان job (مثل `end`) بی‌صدا حذف شوند و `invalid_state` تولید نکنند. تست `extra_callback_error_closes_job` در `engines/echo/tests/echo_protocol.rs`.
- **supervisor:** `_send_live` دیگر frame timeoutشده را دوباره نمی‌فرستد (data در بافر `StreamWriter` می‌ماند و retry صدا را تکرار می‌کرد)؛ یک `send` با مهلت `SEND_TIMEOUT` انجام می‌شود و timeout مستقیماً `overflow` را ست می‌کند. در دو مسیر تمام‌شدن مهلت cancel هنگام overflow، پیش از خروج، پروسه با `await self._close(ep)` بسته می‌شود و terminal با `fatal: True` برمی‌گردد تا `recv_task` معلق روی پروسهٔ reuseشده نماند. `force_shutdown_all()` بدون گرفتن `engine_lock` پروسه‌ها را می‌کشد. `BINA_SEQUENTIAL` به allowlist متغیرهای محیطی `_engine_env` اضافه شد. تست‌های `test_live_overflow_closes_unresponsive_engine_and_next_job_works` و `test_engine_env_passes_bina_sequential` در `test_supervisor.py`.
- **خاموشی سرور (`job_runner.py` + `main.py`):** `AppState.shutdown()` همهٔ `job_cancel`ها را set می‌کند، job taskها را با مهلت کوتاه (۳+۲ ثانیه) cancel/await و `model_tasks` را cancel/await می‌کند، سپس `supervisor.shutdown_all()` را با مهلت ۳ ثانیه امتحان می‌کند و در پایان `force_shutdown_all()` را صدا می‌زند؛ `state.close()` فقط بعد از پایان taskها اجرا می‌شود. lifespan به‌جای `shutdown_all` مستقیم، `state.shutdown()` را صدا می‌زند.
- **مدیریت مدل:** در `ModelsPage.tsx` پیشرفت دانلود دیگر `partial_bytes` را دوباره اضافه نمی‌کند (`state.downloaded_bytes` خودش بایت‌های فایل جاری را دارد). در `engines/dpdfnet/src/main.rs` فقط `model_id == "baseline"` می‌تواند به `dpdfnet_baseline.onnx` fallback کند. در `engines/pokka/src/main.rs` کش `mimi` در `load` موفق پاک می‌شود. در `model_manager.py`: جایگزینی zip در صورت شکست `os.replace(stage, target)` مدل قبلی را از `.old` برمی‌گرداند؛ کلید کش تأیید `spec.uncompressed_size` را هم دارد؛ و در `_download_one` اگر پاسخ 416 بود یا اندازهٔ مورد انتظار نامعلوم بود و `finalize_source` شکست خورد، `.part` حذف می‌شود تا حلقهٔ 416 رخ ندهد. تست‌های `test_download_416_with_wrong_part_removes_part` و `test_verify_cache_invalidated_when_uncompressed_size_changes` در `test_model_manager.py`.
- **UI و میکروفون:** `useMicSession.ts` با `genRef` شروع‌های دیررس `startMicCapture` را بعد از stop/cancel/reset متوقف می‌کند و `onSamples` فقط به سوکت خودش می‌فرستد؛ `mic.ts` ابتدا stream دستگاه ترجیحی را باز می‌کند و بعد stream قبلی را stop می‌کند تا در صورت خطا stream سالم بماند؛ `eventBus.ts` سوکت محلی را نگه می‌دارد و `onopen`/`onclose` سوکت قدیمی دیگر سوکت جدید را پاک نمی‌کند؛ `TtsPage.tsx` `wavBlob` را با `useMemo` بر اساس پایان job و شناسهٔ آن می‌سازد؛ `SttPage.tsx` مقدار `mic_language` را فقط وقتی اعمال می‌کند که پارامتر `language` هنوز روی default manifest باشد.
- **WebSocket میکروفون و پایپ‌لاین:** `ws_mic` دیگر بعد از `load_timeout` + ۵ ثانیه با job در حال اجرا سوکت را نمی‌بندد و تا terminal واقعی job صبر می‌کند؛ صفحه‌های `SttPage` و `DenoisePage` پس از `mic://closed` اگر job هنوز `running`/`queued` باشد تا terminal با `getJob` poll می‌کنند. رویدادهای `pipeline://step` در `pipeline_runner.py` حالا `pipeline_id` دارند تا به‌روزرسانی زندهٔ صفحهٔ پایپ‌لاین کار کند.
- **اجرانشده:** همچنان بدون شل؛ `cargo fmt --check`، `cargo clippy --workspace -- -D warnings`، `cargo test --workspace`، `python3 -m pytest` و `cd apps/web && npm run lint && npm run build` در این محیط اجرا نشده‌اند و باید روی Linux/WSL اجرا و خروجی در همین فایل ثبت شود.

---

## حذف بخش‌های نوع استفاده (تجاری/غیرتجاری) از UI به‌جز صفحه لایسنس‌ها
تاریخ: 2026-12-27.

- **صفحه `/models`:** فیلتر و شمارش نوع استفاده، زیرگروه‌بندی تجاری/غیرتجاری/نامشخص داخل هر دسته، برچسب نوع استفاده روی کارت‌ها و preview هاگینگ‌فیس، انتخابگر نوع استفاده برای مدل‌های سفارشی، و کادرهای هشدار غیرتجاری/نامشخص حذف شدند؛ مدل‌ها فقط در چهار دسته ثابت (صدا به متن، متن به صدا، نویز کنسلینگ، تصویر به متن) نمایش داده می‌شوند. ردیف لایسنس و منبع روی کارت مدل باقی است.
- **سایر صفحه‌ها:** برچسب نوع استفاده از انتخابگر مدل (`EngineSelect.tsx`) و ستون مدل‌ها در صفحه اصلی (`HomePage.tsx`) حذف شد؛ `ModelWarning.tsx` فقط هشدار «نصب/تأیید نشده» را نمایش می‌دهد (هشدارهای غیرتجاری و نامشخص حذف شدند).
- **کد:** ثابت‌ها و تابع `usageType`/`USAGE_*` از `lib/format.ts` و تابع بلااستفادهٔ `updateModelMetadata` از `api/models.ts` حذف شدند. صفحه «لایسنس‌ها» (`/notices`) و API سرور (`commercial_use` و `PATCH`) بدون تغییر ماندند؛ README به‌روزرسانی شد.
- **اجرانشده:** همچنان بدون شل؛ `cd apps/web && npm run lint && npm run build` و سایر دستورهای تأیید در این محیط اجرا نشده‌اند.

---

## انتقال core و API به ریپوی جدا avakit-core
تاریخ: 2026-12-27.

- **ریپوی جدید:** [`mojtabajafarzadeh/avakit-core`](https://github.com/mojtabajafarzadeh/avakit-core) (عمومی) ساخته و شاخهٔ `main` آن با کامیت اولیه (`chore: initial import of avakit-core`) پوش شد. محتوای آن: workspace Rust (`Cargo.toml`/`Cargo.lock`، `crates/`، `engines/`، `tools/engine-conformance`، `tools/prepare-dpdfnet`)، پکیج پایتون host/API در `python/avakit` با نام `avakit-core` (module `avakit`)، تست‌های core در `python/tests`، `install-engines.sh`، مستندات هسته (`docs/protocol.md`، `add-engine.md`، `architecture.md`، `deps.lock.md`، `integration.md`، decisionهای 001..010)، `LICENSE`، `LICENSE_NOTICES.md` (اجزای core) و CI خودش (`cargo fmt/clippy/test` + `pytest`).
- **تغییر core برای رابط‌های دیگر:** `avakit.main.create_app(settings=None, token=None, token_provided=False, extra_routers=(), static_dir=None)`؛ `notices` از core حذف شد (با `extra_routers` تزریق می‌شود)، مسیر `AVAKIT_WEB_DIR`/`apps/web/dist` از core حذف و سرو SPA فقط با `static_dir` فعال می‌شود. تست‌های notices و static UI از تست‌های core جدا شدند و `conftest.py` core به ریشهٔ ریپوی جدید (`parents[2]`) اصلاح شد. `docs/integration.md` نحوهٔ استفاده از API (HTTP/WS) یا crateها/هسته‌ها (Engine Protocol v1) را برای رابط‌های دیگر توضیح می‌دهد.
- **ریپوی avakit:** فایل‌های منتقل‌شده (Cargo workspace، crates، engines، tools، `apps/server/avakit`، تست‌های core) حذف شدند. `avakit-core` در پروژه به‌صورت ریپوی جدا (`../avakit-core`) نگه داشته می‌شود و `run.sh`/`install-engines.sh`/CI آن را در `core/` یا `../avakit-core` پیدا می‌کنند (submodule gitlink با libgit2 این محیط قابل ثبت نبود؛ CI کامیت `43ef362` را در `core/` checkout می‌کند). پوستهٔ اپ در `apps/server/avakit_app/` ساخته شد: `main.py` هستهٔ `avakit.main.create_app` را با `extra_routers=[notices.router]` و `static_dir` صدا می‌زند؛ `notices.py` جدول `LICENSE_NOTICES.md` اپ و `core/LICENSE_NOTICES.md` را ترکیب می‌کند. `pyproject.toml` اپ (`avakit-app`) به `avakit-core` وابسته است. تست‌های اپ در `apps/server/tests/test_app.py` (notices ترکیبی + سرو static/SPA) هستند.
- **اسکریپت‌ها و CI:** `run.sh` مسیر `avakit-core` را پیدا و `pip install -e <core>/python -e apps/server` را انجام می‌دهد و `uvicorn avakit_app.main:create_app --factory` را اجرا می‌کند؛ `install-engines.sh` پوستهٔ نازک روی `<core>/install-engines.sh` است. CI اپ `avakit-core` را روی کامیت pin‌شده در `core/` checkout می‌کند و تست‌های Rust core، تست‌های Python core و اپ، و lint/build وب را اجرا می‌کند. `LICENSE_NOTICES.md` بین اپ و core تقسیم شد و README/AGENTS/docs به‌روزرسانی شدند.
- **اجرانشده:** همچنان بدون شل؛ تست‌ها و buildها (`cargo fmt/clippy/test` در avakit-core، `pytest` در avakit-core/python و ریشه، `npm run lint && npm run build`) در این محیط اجرا نشده‌اند. tag `v0.1.0` روی avakit-core از این محیط ساخته نشد؛ اپ روی کامیت `43ef362` pin است.

---

## بخش خلاصه‌سازی با هسته‌های llm-api و llama
تاریخ: 2026-12-27.

- **هسته‌ها (avakit-core):** `engines/llm-api` (API سازگار با OpenAI با `ureq`/rustls؛ پارامترهای `base_url`، `model_name`، `api_key` با `secret: true`، `system_prompt` با `multiline: true`، `temperature`، `max_tokens` و پیشرفته‌های `top_p`، `chunk_chars`، `timeout_seconds`؛ cancel هر ۱۰۰ms) و `engines/llama` (llama.cpp داخلی با `llama-cpp-2 = 0.1.161`؛ مدل GGUF `qwen2.5-1.5b-instruct-q4-k-m` با URL/sha256/حجم در manifest و دانلود فقط با کلیک کاربر؛ متن زنده با `partial` و cancel در هر توکن). crate مشترک `crates/summarize-common` برای `chunk_text` و map-reduce.
- **kind جدید `summarize`:** در `VALID_KINDS` پایتون، manifest Rust، schemaهای پایپ‌لاین، `PipelineStep`، و UI (`KIND_LABELS`، ناوبری، صفحه اصلی، مدل‌ها، پایپ‌لاین‌ها، مسیر `/summarize`).
- **defaultهای هر هسته:** migration 5 جدول `engine_defaults`، `EngineDefaultsStore` با اعتبارسنجی `validate_param_value`، `GET/PUT /api/engines/{id}/defaults`، ادغام manifest ← ذخیره‌شده ← params در `effective_params` (اجرا و pipeline)؛ مقادیر `secret: true` با `***` در پاسخ jobها (REST/WebSocket) و `meta.params` آرتیفکت ماسک می‌شوند (`redact_secret_params`/`public_job_dict`).
- **UI:** `ParamSchema` فیلدهای `multiline`/`secret`؛ `ParamForm` textarea تمام‌عرض و ورودی رمز؛ `useEngineParams` بارگذاری defaultهای ذخیره‌شده و `saveDefaults`؛ `ParamDefaultsActions` («ذخیره به‌عنوان پیش‌فرض») در هر پنج صفحه بخش؛ `SummarizePage` با ورودی متن/Library، متن زنده، خروجی قابل ویرایش، کپی، دانلود TXT/JSON و «ارسال به…».
- **تست‌ها:** `python/tests/test_domain/test_engine_params.py` و `python/tests/test_presentation/test_api_summarize.py` در avakit-core (اعتبارسنجی defaults، persistence، ماسک secret، استفاده در job/pipeline، manifestهای summarize). تست‌های Rust برای chunk/map-reduce، config و درخواست llm-api، resolve فایل GGUF و UTF-8 در llama.
- **مستندات/CI:** README/AGENTS/docs در هر دو ریپو، `LICENSE_NOTICES.md` و `docs/deps.lock.md` هسته، `install-engines.sh`، نصب `cmake`/`clang`/`libclang-dev` در CI هسته، و pin اپ روی `fc409b4`.
- **اجرانشده:** همچنان بدون شل؛ `cargo fmt --check`/`clippy`/`test`، `pytest` و `npm run lint && npm run build` در این محیط اجرا نشده‌اند و از طریق CI بررسی می‌شوند؛ `Cargo.lock` هسته با یک workflow موقت (`cargo metadata`) به‌روز و کامیت شد.

---

## افزودن ترجمهٔ TinyTranslate با بسته‌های زبانی و پایپ‌لاین
تاریخ: 2026-12-29.

- **هسته (avakit-core):** crate `engines/tinytranslate` با وابستگی git pin به `dkaraush/tinytranslate` (`7a5531ca...`) و `kind: "translate"`؛ کش `SharedCore` و ساخت `Translator` برای جفت زبان با `load_with_core`، خطای `model_not_found` با پیام فارسی برای بستهٔ زبان نبود، پارامترهای کامل TinyTranslate (`source_lang`/`target_lang` با ۸۲ زبان و `option_labels`، `formality`، `speaker_gender`، `addressee_gender`، `variant`، `beam`، `length_penalty`، `max_tokens_per_chunk`، `html`، `threads`)، streaming با `partial` و بررسی cancel در هر گام.
- **مدل و addonها:** مدل پیش‌فرض `fa-de-en` با ۱۰ فایل و ۷۹ زبان دیگر به‌عنوان addon؛ فایل‌های منبع gzip با `git_sha1`/`size`/`uncompressed_size` pin شده به commit؛ پشتیبانی `ModelAddon`/`ModelSpec.addons` در Rust/Python، migration 7 (`model_addon_state`)، وضعیت `ModelStatus.addons`، دانلود/تأیید/resume/حذف addonها در `ModelManager` و endpointهای `/api/models/{engine}/{model}/addons/{id}/download` و `DELETE`.
- **نوع `translate` و پایپ‌لاین:** افزودن به `VALID_KINDS` پایتون، schema پایپ‌لاین، manifest Rust و ساخت Artifact متنی؛ پایپ‌لاین‌ها با هستهٔ `translate` کار می‌کنند.
- **UI:** صفحهٔ جدید `/translate` (`TranslatePage.tsx`) با انتخاب زبان‌ها/جابه‌جایی، فرم کامل پارامترها، ورودی متن یا کتابخانه، partial، خروجی قابل ویرایش و کپی/TXT/JSON/ارسال به…، هشدار addon نصب‌نشده با لینک `/models`؛ فهرست جمع‌شونده/قابل‌جست‌وجوی بسته‌های زبانی با وضعیت/پیشرفت/دریافت/حذف در صفحهٔ مدل‌ها؛ `ParamForm` با `option_labels`؛ افزودن «ترجمه» به ناوبری، صفحهٔ اصلی، دسته‌های مدل‌ها، ویرایشگر پایپ‌لاین و ورودی متنی پایپ‌لاین.
- **مستندات/بسته‌بندی:** READMEها، `docs/architecture.md`، `docs/add-engine.md`، `docs/deps.lock.md`، `LICENSE_NOTICES.md`، `install-engines.sh`، `ENGINE_IDS` و smoke test بستهٔ انتشار برای هستهٔ جدید به‌روزرسانی شدند.
- **اجرانشده:** بدون شل؛ `cargo fmt/clippy/test`، `pytest` و `npm run lint && npm run build` از طریق CI بررسی می‌شوند؛ `Cargo.lock` و manifest با workflow موقت تولید شد و pin اپ روی `57325a4` است.

---

## افزودن مدل محلی GGUF برای خلاصه‌ساز (نصب فایل مدل تک‌فایلی)
تاریخ: 2026-12-27.

- **مشکل:** فایل‌های `.gguf` محلی از صفحه `/models` قابل افزودن نبودند: تب‌های افزودن مدل فقط هاگینگ‌فیس و ZIP بودند، ورود فایل از مرورگر به سقف `max_upload_bytes` (پیش‌فرض 512MB) محدود بود و مدل پیش‌فرض `llama` حدود 1.1GB است؛ مسیرهای zip محلی هم به همان سقف آپلود وابسته بودند.
- **هسته (avakit-core):** متد `ModelManager.install_local_file` و مسیرهای `POST /api/models/install-file` (مسیر فایل روی سرور) و `POST /api/models/install-file-upload` (آپلود مرورگر): فایل تک‌فایلی (مثل `.gguf`) را بدون zip در `<models>/<engine>/<model_id>/` کپی می‌کند، نام فایل و `model_id` را امن‌سازی/از نام فایل می‌سازد، sha256/حجم را ثبت می‌کند و به‌عنوان مدل سفارشی (`source: "local"`) در `/api/models`، `/api/engines` و انتخابگر مدل صفحه‌ها ظاهر می‌شود. سقف آپلود مدل‌ها از `max_upload_bytes` جدا شد: ۸ GiB برای فایل و ۱۶ GiB برای بسته zip؛ مسیرهای محلی zip هم دیگر سقف آپلود ندارند.
- **UI:** تب «فایل مدل (GGUF)» در کارت «افزودن مدل» صفحه `/models` با انتخاب فایل مرورگر یا مسیر سرور، انتخاب هسته و شناسه مدل (خودکار از نام فایل)، هشدار تداخل با شناسه manifest، و برچسب «از فایل محلی» روی کارت مدل. پس از نصب، مدل در انتخابگر مدل صفحه `/summarize` (هسته `llama`) قابل انتخاب است.
- **تست‌ها:** تست‌های API برای نصب از مسیر، آپلود با نام ناهمگون/مسیردار، نادیده‌گرفتن سقف `max_upload_bytes`، اجرای job با مدل محلی، حذف، خطاهای ورودی/توکن/تداخل شناسه manifest.
- **مستندات:** README اپ، `docs/architecture.md`، `docs/structure.md`، `docs/integration.md` هسته و `avakit-core/docs/architecture.md` به‌روزرسانی شدند؛ pin اپ روی `4462f3f`.
- **اجرانشده:** بدون شل؛ تست‌های core/app و lint/build وب از طریق CI بررسی می‌شوند.

---

## راهنمای نصب هستهٔ خلاصه‌سازی و اسکن مجدد در صفحه مدل‌ها
تاریخ: 2026-12-27.

- در صفحه `/models` دکمهٔ «اسکن مجدد هسته‌ها» اضافه شد تا پس از نصب هسته‌های جدید (`./install-engines.sh llm-api llama`) بدون ری‌استارت سرور، فهرست هسته‌ها و انتخابگر «بخش و هسته» به‌روز شود؛ خطاهای manifest هسته‌ها هم در پیام همان صفحه نمایش داده می‌شود.
- اگر هیچ هسته‌ای از بخش خلاصه‌سازی نصب نباشد، تب «فایل مدل (GGUF)» پیام راهنما با دستور نصب و نیازمندی‌های `llama` نشان می‌دهد. README هم به لزوم نصب مجدد هسته‌ها پس از به‌روزرسانی avakit-core اشاره می‌کند.
- `install-engines.sh` هسته حالا هر هسته را جداگانه build و نصب می‌کند؛ خطای یک هسته (مثلاً `llama` بدون cmake/clang) مانع نصب بقیه (مثل `llm-api`) نمی‌شود و در پایان لیست خطاها را برمی‌گرداند. pin اپ روی `bdf7ff6`.
- صفحه `/models` هنگام باز شدن خودش هسته‌ها را اسکن می‌کند (تا هستهٔ تازه‌نصب‌شده بدون ری‌استارت دیده شود) و خطاهای manifest هسته‌ها را نشان می‌دهد. `run.sh` هم اگر قبلاً هسته‌ای نصب شده باشد، هسته‌های جدید `avakit-core` (مثل `llama` و `llm-api`) را خودکار build/نصب می‌کند و در صورت خطا فقط هشدار می‌دهد.
- **اجرانشده:** بدون شل؛ lint/build وب از طریق CI بررسی می‌شود.

---

## حفظ انتخاب هسته و مدل هنگام جابه‌جایی بین صفحه‌ها

- **مشکل:** انتخاب هسته و مدل در `useEngineSelection` فقط در state کامپوننت نگه داشته می‌شد؛ چون ناوبری صفحه‌ها full reload است، با رفتن به صفحه دیگر و برگشت، انتخاب‌ها به هسته/مدل پیش‌فرض برمی‌گشتند.
- **رفع:** انتخاب `{engineId, modelId}` هر بخش (kind) در `localStorage` با کلید `avakit-engine-selection:<kind>` ذخیره می‌شود و هنگام بارگذاری صفحه بازیابی می‌شود؛ اگر هسته یا مدل ذخیره‌شده دیگر نصب نباشد، به‌ترتیب به اولین هسته و مدل پیش‌فرض همان هسته برمی‌گردد. ساختار state و API هوک تغییر نکرده و همه صفحه‌های STT/TTS/حذف نویز/OCR/خلاصه‌سازی از همین مسیر بهره می‌برند.
- **اجرانشده:** بدون شل؛ lint/build وب از طریق CI بررسی می‌شود.

---

## تعریف مدل‌های API در صفحه مدل‌ها

- **مشکل:** مدل‌هایی که از طریق یک API سازگار با OpenAI در دسترس بودند (مثل مدل‌های Ollama یا API ابری برای هسته `llm-api`) فقط از طریق پارامترهای صفحه تنظیمات قابل استفاده بودند و در بخش «مدل‌ها» و «افزودن مدل» مدلی برای آن‌ها تعریف نمی‌شد.
- **هسته (avakit-core):** بلوک اختیاری `api_model` در manifest (`params`, `required`, `id_from`, `url_param`) با اعتبارسنجی در `domain/engine.py` و `crates/engine-protocol/src/manifest.rs`؛ هسته `llm-api` این بلوک را برای `base_url`/`model_name`/`api_key` اعلام می‌کند. migration 6 ستون `config_json` را به `installed_models` اضافه می‌کند؛ `ModelSpec.config`، `ModelManager.install_api_model` (اعتبارسنجی با schema پارامترها، ساخت خودکار `model_id`، `source: "api"`، `complete/installed` بلافاصله، ماسک کلید در `api_config`)، `default_model_id` (اولین مدل API وقتی manifest مدل پیش‌فرض ندارد) و `POST /api/models/install-api`. `effective_job_params` مقادیر `config` مدل API را روی params نهایی اعمال می‌کند و مدل در `/api/models`، `/api/engines`، انتخابگر مدل، «ارسال به…» و پایپ‌لاین‌ها مثل مدل‌های دیگر در دسترس است. `GET /api/engines` فیلد `api_model` و `default_model` را برمی‌گرداند.
- **UI (avakit):** تب «از API» در کارت «افزودن مدل» صفحه `/models` که هسته‌های دارای `api_model` را از `/api/engines/scan` می‌گیرد و فرم فیلدها را از روی schema همان پارامترها با `ParamForm` می‌سازد؛ برچسب «تعریف‌شده با API»، وضعیت «آماده استفاده»، نمایش تنظیمات API (با کلید ماسک‌شده) روی کارت مدل و حذف مدل. در صفحه‌های بخش، پارامترهایی که مدل API فراهم می‌کند از فرم پنهان می‌شوند (`engineFormParams`). `run.sh` هنگام اجرا manifest هسته‌های نصب‌شده را با نسخهٔ `avakit-core` همگام می‌کند تا فیلد جدید `api_model` بدون نصب مجدد هسته در دسترس باشد.
- **تست‌ها:** تست‌های manifest (Rust/Python) و تست‌های API برای ثبت/اعتبارسنجی/ماسک/اجرای job/«ارسال به...»/ذخیره‌سازی و حذف مدل API در `test_api_api_models.py`. pin اپ روی `47f606a`.
- **اجرانشده:** بدون شل؛ تست‌ها و lint/build از طریق CI بررسی می‌شوند.

---

## تنظیمات مستقل هر نود پایپ‌لاین

- **ویرایشگر مشترک نودها:** `components/PipelineEditor.tsx` با کارت جداگانه برای هر مرحله ساخته شد: نوع مرحله، انتخاب هسته (به‌همراه «خودکار»)، انتخاب مدل از مدل‌های همان هسته (پیش‌فرض هسته/همه مدل‌های نصب‌شده و API)، هشدار وضعیت مدل (`ModelWarning`) و فرم کامل `ParamForm` با پارامترهای اصلی و «تنظیمات بیشتر» و پیشنهاد فایل‌های مدل. برای مدل‌های API فیلدهای `api_model.params` مثل صفحه‌های بخش‌ها پنهان می‌شوند.
- **ذخیره فقط تفاوت‌ها:** مقدار اولیه هر نود از پیش‌فرض‌های manifest و پیش‌فرض‌های ذخیره‌شده هسته (`GET /api/engines/{id}/defaults`) ساخته می‌شود و در `params` هر مرحله فقط فیلدهایی ذخیره می‌شوند که با آن پیش‌فرض‌ها تفاوت دارند؛ دکمه «بازگرداندن به پیش‌فرض‌های هسته» مدل و تغییرات همان نود را پاک می‌کند. با تغییر هسته، مدل و پارامترهای همان نود به پیش‌فرض‌های هسته جدید برمی‌گردد؛ روی «خودکار» فقط پیام راهنما نمایش داده می‌شود. `ParamForm` اکنون `idPrefix` اختیاری می‌گیرد تا چند فرم در یک صفحه شناسه‌های یکتا داشته باشند.
- **صفحه پایپ‌لاین‌ها:** `PipelinesPage.tsx` دکمه «پایپ‌لاین جدید» و دکمه «ویرایش» در نمای پایپ‌لاین انتخاب‌شده (از جمله presetها) دارد؛ ذخیره با `createPipeline`/`updatePipeline` انجام می‌شود و لغو بدون تغییر برمی‌گردد. فرم ساخت قبلی از ستون چپ حذف و به ویرایشگر ستون راست منتقل شد؛ خلاصه هر نود مدل انتخاب‌شده را هم نشان می‌دهد و نمای اجرا/تاریخچه دست‌نخورده ماند. تغییری در `avakit-core` لازم نبود چون `model_id`/`params` هر مرحله از قبل در پایپ‌لاین ذخیره و هنگام اجرا به job همان مرحله داده می‌شود.
- **اجرانشده:** بدون شل؛ `npm run lint && npm run build` و تست‌ها از طریق CI بررسی می‌شوند.

---

## ضبط صدای سیستم در STT و حذف نویز زنده

- **ضبط و ترکیب صدا (`apps/web/src/audio/mic.ts`):** منبع زنده `mic` / `system` / `mixed` اضافه شد. صدای سیستم با `getDisplayMedia({ video: true, audio: true, systemAudio: 'include', windowAudio: 'system', suppressLocalAudioPlayback: false })` گرفته می‌شود؛ تِرَک ویدیو فقط برای پذیرش مرورگر درخواست و تا پایان نشست زنده نگه داشته می‌شود. نبود تِرَک صوتی یا نداشتن پشتیبانی با پیام فارسی روشن گزارش می‌شود. `acquireLiveAudio` جریان‌ها را هم‌زمان در کلیک کاربر (پیش از هر `await`) می‌گیرد؛ `startLiveCapture` پس از `mic://started` با نرخ توافق‌شده گراف `AudioContext` را می‌سازد، میکروفون و سیستم را با `GainNode` (وزن ۰٫۵ در حالت ترکیبی) مخلوط می‌کند و صدای استریوی سیستم را در AudioWorklet (و fallback با `ScriptProcessorNode`) با میانگین کانال‌ها به مونو تبدیل می‌کند. آزادسازی همهٔ تِرَک‌ها در خطا/لغو/بسته‌شدن زودهنگام WebSocket تضمین شده است.
- **نشست زنده (`apps/web/src/hooks/useMicSession.ts`):** گزینهٔ `source` اضافه شد؛ `mic.start` در STT و Denoise پیش از هر `await`/اتصال WebSocket جریان‌ها را می‌گیرد، گراف صدا را بعد از `mic://started` می‌سازد و `ended` شدن تِرَک سیستم (قطع اشتراک از نوار مرورگر) را به پایان مرتب نشست و ذخیرهٔ خروجی تبدیل می‌کند. منطق `genRef` برای جلوگیری از نشست‌های دیررس حفظ شد.
- **رابط کاربری:** کامپوننت مشترک `LiveSourcePicker` در بخش ورودی زندهٔ `SttPage` و `DenoisePage` با سه گزینه («میکروفون من»، «صدای سیستم / تب ویدیوکال»، «میکروفون + صدای سیستم (ترکیبی)»)، راهنمای فعال‌کردن «اشتراک صدا» و توصیهٔ هدفون در حالت ترکیبی؛ انتخاب منبع در `localStorage` (`avakit-live-source`) ذخیره می‌شود و در مرورگر بدون پشتیبانی، گزینه‌های سیستمی غیرفعال و پیام راهنما نمایش داده می‌شود. در Denoise گزینهٔ «پخش زندهٔ خروجی تمیز» اضافه شد (میکروفون پیش‌فرض روشن، سیستم/ترکیبی پیش‌فرض خاموش) و `setMuted` در `useLiveAudio`/`StreamingWavPlayer` اضافه و `reset` مقدار mute را برمی‌گرداند.
- **مستندات:** README، `docs/architecture.md` و تصمیم 011 به‌روزرسانی شدند؛ محدودیت ضبط صدای اپ‌های native که مرورگر/سیستم‌عامل در اختیار نمی‌گذارد ذکر شده است. هیچ تغییری در `avakit-core`، پروتکل یا هسته‌ها لازم نبود.

---

## ویرایشگر ورک‌فلوی گرافی برای پایپ‌لاین‌ها

- **هسته (avakit-core):** مدل گراف خالص در `domain/pipeline.py` (اعتبارسنجی ساختار، تشخیص چرخه و ترتیب توپولوژیک) اضافه شد. migration 8 ستون `graph_json` را به `pipelines` افزود؛ `PipelineStore` ردیف‌های قدیمی `steps_json` را به گراف خطی تبدیل می‌کند، ورودی قدیمی `steps` در API هم پذیرفته می‌شود و `steps` فقط به‌عنوان نمای خطی/توپولوژیک سازگار برمی‌گردد. سه preset (`denoise → stt`، `ocr → tts`، `stt → tts`) هنگام seed به گراف تبدیل می‌شوند. `schemas.py`/`routers/pipelines.py` نودها/یال‌ها و ورودی اجرای هدف‌دار (`node_id`/`port`) را پذیرفتند. `pipeline_runner.py` گراف را به ترتیب توپولوژیک اجرا می‌کند: پورت‌های ورودی از `accepts` manifest و خروجی از `produces` (نود خودکار `in`/`out` عمومی با بررسی نوع در زمان اجرا)، سازگاری نوع و تبدیل `pdf → image`، fan-out خروجی به چند مصرف‌کننده، پرکردن پورت‌های اجباری بدون سیم از ورودی اجرا (ورودی بدون هدف برای سازگاری خطی به ریشهٔ سازگار می‌رسد) و نادیده‌گرفتن پورت اختیاری بدون سیم. خطا Artifactهای مراحل قبل را حفظ و نودهای بعدی را `skipped` و لغو نودهای بعدی را `cancelled` می‌کند؛ رکورد اجرا `node_id`، وضعیت همهٔ نودها و `error_node_id` و رویدادهای `pipeline://step` هم `node_id` دارند.
- **رابط کاربری (avakit):** وابستگی `@xyflow/react` (`^12.12.1`، MIT) افزوده و در `docs/deps.lock.md` ثبت شد. بوم `components/workflow/WorkflowCanvas.tsx` با pan/zoom، مینی‌مپ، grid و پالت جست‌وجوپذیر `EnginePalette.tsx`؛ نود سفارشی `EngineNode.tsx` با پورت‌های manifest/عمومی و وضعیت اجرا؛ `NodeInspector.tsx` با تنظیمات کامل هسته/مدل/پارامترها و ذخیره فقط تفاوت‌ها با پیش‌فرض‌ها؛ و `WorkflowRunPanel.tsx` با ورودی مستقل (متن/فایل/کتابخانه) برای هر پورت اجباری بدون سیم ساخته شد. `PipelineEditor.tsx` ویرایشگر گراف است (drag و ذخیره موقعیت‌ها، اتصال با بررسی سازگاری نوع/پورت اشغال/چرخه، حذف نود/سیم، حذف خودکار سیم‌های ناسازگار هنگام تغییر هسته) و `PipelinesPage.tsx` فهرست پایپ‌لاین‌ها را نگه داشته و ویرایشگر را تمام‌عرض و نمای اجرا را read-only با نودهای رنگی، سیم‌های متحرک در حین اجرا، خطا/لغو، خروجی و لینک Artifact در هر نود نشان می‌دهد. helper مشترک پورت/سازگاری/اعتبارسنجی در `lib/workflow.ts` است.
- **تست‌ها:** `python/tests/test_presentation/test_pipeline_graph.py` شامل migration و تبدیل `steps` قدیمی، CRUD/موقعیت/preset/چرخه/سیم تکراری، fan-out، ریشه‌های هدف‌دار، پورت اختیاری، خطای نوع با `skipped` و حفظ Artifact، ورودی لازم و اعتبارسنجی ورودی هدف‌دار، لغو نودهای باقی‌مانده، و رویدادهای `pipeline://step` با `node_id`.
- **بررسی:** از طریق CI (pytest هسته، تست‌های اپ، `npm run lint && npm run build`) با pin اپ روی `feaf19b`؛ بررسی دستی مرورگر (ساخت گراف، اتصال نامعتبر/چرخه، ذخیره/بارگذاری موقعیت‌ها، اجرای چندنودی/fan-out، لغو و خطا، باز شدن presetهای قدیمی) بدون شل روی دستگاه انجام نشد.
- **اجرانشده:** بدون شل؛ `npm run lint && npm run build` و تست‌ها از طریق CI بررسی می‌شوند. تست دستی با Chrome/Edge دسکتاپ و یک تب ویدیوکال (فعال‌کردن Share audio، حالت ترکیبی، قطع اشتراک، و خاموش‌بودن پیش‌فرض پخش زندهٔ Denoise برای منبع سیستمی) روی سیستم کاربر لازم است.



---

## نودهای چندپورتی ورودی و خروجی ورک‌فلو

- **هسته (avakit-core):** انواع نود `input`/`output` با `label` و پورت‌های `{id, label, type}` به مدل گراف، طرح API و `graph_json` اضافه شدند؛ `steps` فقط نودهای هسته را دارد و سقف ۱۰ نود حفظ شد. `domain/pipeline.py` جهت و شناسهٔ پورت‌های دو سر سیم، سازگاری نوع نودهای endpoint، تک‌منبع‌بودن مقصد و نبود چرخه را بررسی می‌کند (تبدیل `pdf → image` فقط برای هسته). `pipeline_runner.py` داده را با کلید `(node_id, port_id)` مسیریابی می‌کند: نود ورودی از ورودی هدف‌دار `node_id`/`port` برای هر پورت متصل تغذیه می‌شود، نود خروجی نتیجه را در `run.outputs` (`node_id`, `port`, `type`, `artifact_id`) ثبت و در صورت اتصال ادامه بدون تغییر عبور می‌دهد؛ پورت‌های آزاد نادیده گرفته می‌شوند، نود ورودی/خروجی بدون اتصال و خروجی عبوری بدون منبع پیش از اجرا با نام نود و پورت خطا می‌دهند. ورودی مستقیم به خروجی فقط یک بار (در صورت نبود Artifact) در کتابخانه ساخته می‌شود و همان شناسه در انشعاب‌ها/عبورها بازاستفاده می‌شود؛ نودهای جدید بدون Job وضعیت و رویداد مرحله دارند و خطا/لغو/خروجی‌های میانی جدا حفظ می‌شوند.
- **رابط کاربری (avakit):** در پالت و بوم کارت‌های آبی ورودی و سبز خروجی اضافه شدند؛ بازرس امکان نام‌گذاری نود و افزودن/نام‌گذاری/تغییر نوع/حذف پورت‌های متن، صدا، تصویر و PDF را با چند پورت هم‌نوع می‌دهد و حذف سیم‌های ناسازگار فقط پس از تأیید انجام می‌شود. نود ورودی فقط سوکت ارسال و هر ردیف نود خروجی سوکت دریافت و ارسال متناظر دارد؛ `WorkflowRunPanel` برای هر پورت متصل نود ورودی فیلد مستقل و الزامی (متن/فایل/کتابخانه) می‌سازد و مقادیر را در تعریف فلو ذخیره نمی‌کند؛ نتایج هر پورت خروجی روی کارت و در گزارش با نام، پیش‌نمایش متن/تصویر، پخش صدا یا لینک PDF و دریافت فایل (`OutputResultView`) نمایش داده می‌شوند.
- **تست‌ها:** تست‌های `test_pipeline_graph.py` برای ذخیره/بازخوانی نودهای endpoint و پورت‌ها، دو پورت هم‌نوع با داده‌های متفاوت، متن و صوت هم‌زمان به یک هسته، انشعاب و ساخت یک‌بارهٔ Artifact، خروجی پایانی و عبوری، اتصال نامعتبر، خطای پیش از اجرا، ورودی ناقص/ناسازگار، خطای نوع خروجی با حفظ Artifact میانی و لغو با نودهای ورودی/خروجی اضافه شدند.
- **بررسی:** از طریق CI (pytest هسته، تست‌های اپ، `npm run lint && npm run build`) با pin اپ روی `40e4651`؛ بررسی دستی مرورگر (تغییر نام/حذف پورت، بازکردن مجدد فلو و تطابق نتیجهٔ هر شاخه با پورت آن) بدون شل روی دستگاه انجام نشد.


---

## بازبینی عمیق و پلن رفع اشکال آواکیت

تاریخ: 2026-12-31. مرجع: پلن «بازبینی عمیق و پلن رفع اشکال آواکیت».

- **هسته (avakit-core، `8cdd155` + `aca7ece`):**
  - پایان غیرعادی job با خطای پروتکلی host (`DomainError`) پروسهٔ هسته را می‌بندد و از `_processes` حذف می‌کند؛ job بعدی پروسه و جریان تازه دارد (`supervisor.py`, تست `test_protocol_error_discards_engine`).
  - فیلد `"load": true` در schema پارامترهای manifest پذیرفته شد؛ `load_params_for` فقط همین پارامترها را در پیام `load` می‌فرستد و `Supervisor.load_and_run_job(load_params=...)` پارامترهای `load` و `start` را جدا می‌کند. manifestهای هسته‌ها علامت‌گذاری شدند (`tinyasr`: threads؛ `tinytranslate`: source_lang/target_lang/threads؛ `dpdfnet`: mode/attenuation_limit_db/threads؛ `bina`: single/threads/parallel/reader؛ `llama`: context_size/threads/gpu_layers؛ `pokka`: threads/q8_flow). مستند `docs/add-engine.md` و `docs/architecture.md` به‌روز شد. تست شمارش `load` با هستهٔ ساختگی (`test_engine_lifecycle.py`) اضافه شد.
  - `resolve_model_dir` در job و `resolve_step_engine` در گراف با `asyncio.to_thread` اجرا می‌شوند تا `model_status` event loop را قفل نکند؛ تست ثبت thread در همان فایل.
  - `fail_unfinished` در exceptهای بیرونی `run_pipeline` وضعیت stepهای `running`/`pending` را پایانی می‌کند و `error_step`/`error_node_id` را ست می‌کند (`test_unexpected_node_exception_finalizes_all_steps`).
  - `PipelineStore.get` برای شناسهٔ نامعتبر/ناموجود 404 `not_found` برمی‌گرداند و تست‌های `test_api_card17.py` به‌روز شدند.
- **اپ (avakit، `bafb4d7` + `db42c6e`):**
  - نقشهٔ تیرهٔ `index.css` کامل شد (slate-900/950، teal، rose-300، violet/blue، red/amber-950، sky-400، `bg-white/80`)؛ اسکریپت `apps/web/scripts/check-dark-palette.mjs` با self-check برای shadeهای نامپ‌شده و utility سفید نامپ‌شده اضافه شد، در `package.json` به‌صورت `check:theme` و در job `web` فایل CI اجرا می‌شود.
  - `validateGraphForSave` در `lib/workflow.ts` سه قاعدهٔ endpoint host و نود بدون پورت را پیش از ذخیره در `PipelineEditor.tsx` بررسی می‌کند.
  - pin هسته در `ci.yml` (دو جا) و `README.md`/`AGENTS.md` روی `aca7ece` تنظیم شد و مستندات `docs/add-engine.md` و `docs/architecture.md` اپ هم به‌روز شدند.
- **دستورهای تأیید (از طریق GitHub Actions؛ شل روی دستگاه در دسترس نیست):**
  - `avakit-core` — `Python host (pytest)`: passed (2m 3s، job 164022149074).
  - `avakit-core` — `Rust (fmt, clippy, test)`: passed (7m 40s، job 164022148569).
  - `avakit` — `Python (core + app tests)`: passed (2m 15s، job 164022318785).
  - `avakit` — `Web UI (lint, build)` شامل `npm run lint`، `npm run check:theme` و `npm run build`: passed (23s، job 164022318325).
  - `avakit` — `Core Rust (fmt, clippy, test)`: passed (7m 59s، job 164022318566).
- **بررسی نشده:** تست دستی مرورگر (`/pipelines` در تم روشن/تیره، نودهای ورودی/خروجی، حذف پورت/سیم و تأیید حذف سیم ناسازگار، اجرای گراف با دو پورت هم‌زمان) روی دستگاه کاربر انجام نشده است.
