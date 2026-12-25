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
