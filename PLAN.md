# PLAN.md: استودیوی آفلاین صدا و متن (نام کاری: `avakit`)

## 1. محصول
وب‌اپ محلی آفلاین روی Linux/WSL (Ubuntu 24.04)، UI در مرورگر (قابل استفاده از مرورگر ویندوز روی `localhost`)، فارسی و انگلیسی، با الهام از [VoxaLocal](https://github.com/amirrezamortazavifard/VoxaLocal).

| بخش | ورودی | خروجی | هسته‌های اولیه |
|---|---|---|---|
| STT | میکروفون (مرورگر)، فایل صوتی | متن + زمان‌بندی | tinyasr با `en-fa.tzf` (پیش‌فرض) و `shenava-rizeh-v1.6.tzf` |
| TTS | متن | صوت | pokka و pokka mini |
| Denoise | میکروفون (مرورگر)، صوت | صوت تمیز | DPDFNet بهینه‌شده با fast-dpdfnet |
| OCR | تصویر، PDF | متن + کادر خطوط | Bina 0.4 Microscopy |

از VoxaLocal می‌گیریم: رونویسی فایل (OGG/MP3/WAV/FLAC/M4A)، نمایش waveform، تاریخچه SQLite، خروجی SRT/TXT/JSON، نرمال‌ساز فارسی، Model Manager و سایدبار جمع‌شونده.

خارج از نسخه 1: macOS و Windows desktop، hotkey سراسری، پنجره شناور، installer، مارکت آنلاین پلاگین، ویرایشگر گرافی pipeline، GPU.

## 2. لایسنس (قبل از انتشار حتماً رعایت شود)
| جزء | لایسنس | اثر |
|---|---|---|
| VoxaLocal، tinyasr، Shenava | GPL-3.0(-or-later) | کل پروژه `GPL-3.0-or-later` |
| Bina 0.4 (کد و وزن‌ها) | **CC BY-NC 4.0** | **استفاده غیرتجاری**؛ داخل بسته/توزیع اصلی قرار نگیرد |
| pokka | Apache-2.0 | attribution صداها و Mimi (CC-BY-4.0) |
| fast-dpdfnet / DPDFNet | Apache-2.0 | ذکر Ceva |
| Silero VAD | MIT | ذکر در notices |
| pypdfium2 / PDFium | BSD-3-Clause / Apache-2.0 (pypdfium2)؛ PDFium و کتابخانه‌های همراه | لایسنس‌ها در notices |

هسته OCR یک «model pack» اختیاری است که کاربر خودش دانلود می‌کند و هشدار غیرتجاری می‌بیند. ترکیب کد NC با پروژه GPL ابهام حقوقی دارد؛ پس sidecar مربوط به OCR در ریپوی جدا و با لایسنس خود Bina نگه داشته و جدا از توزیع اصلی نصب شود. اگر محصول تجاری است، این هسته باید عوض شود.

## 3. معماری

```
React UI (مرورگر: STT | Denoise | TTS | OCR | Library | Models | Settings)
        │ HTTP REST + WebSocket (localhost)
Python Host (FastAPI + WebSocket + SQLite):
  EngineRegistry · Supervisor · JobQueue · Router · AudioIO · ArtifactStore · ModelManager
        │ Engine Protocol v1 (stdio)
 engine-tinyasr   engine-pokka   engine-dpdfnet   engine-bina
```

چرا پروسه جدا: sherpa-onnx و `ort` هر کدام ONNX Runtime خودشان را static link می‌کنند و در یک باینری احتمال تداخل دارند. همچنین crash یک مدل برنامه را نمی‌بندد، و هسته جدید (حتی غیر Rust) فقط یک پوشه است.

### ساختار ریپو
```
apps/web/                     # React + TypeScript + Tailwind (UI در مرورگر)
apps/server/                 # Python host: FastAPI + WebSocket + SQLite
crates/engine-protocol/     # typeها و framing (مشترک host/هسته‌ها)
crates/engine-sdk/           # حلقه اصلی مشترک sidecarها (Rust)
crates/fa-text/              # نرمال‌ساز فارسی
engines/{echo, tinyasr, pokka, dpdfnet}/
tools/engine-conformance/    # تست‌کننده هر هسته
tools/prepare-dpdfnet/       # اسکریپت Python فقط زمان build
docs/{protocol.md, add-engine.md, deps.lock.md, progress.md}
```

### 3.1 manifest هسته
مسیر: `~/.local/share/avakit/engines/<id>/engine.json` (در لینوکس؛ `XDG_DATA_HOME` محترم است).

```json
{
  "protocol": 1,
  "id": "tinyasr",
  "version": "0.1.0",
  "kind": "stt",
  "exec": "engine-tinyasr",
  "accepts": [{"type": "audio", "rate": 16000, "channels": 1}],
  "produces": ["text"],
  "streaming": true,
  "languages": ["fa", "en"],
  "models": [{
    "id": "en-fa", "default": true,
    "files": [{"name": "en-fa.tzf", "url": "...", "sha256": "...", "size": 34619127}],
    "license": "GPL-3.0-or-later", "commercial_use": true
  }],
  "params": {"threads": {"type": "integer", "default": 4, "min": 1, "max": 16}}
}
```
UI فرم تنظیمات هر هسته را از `params` می‌سازد.

### 3.2 Engine Protocol v1
هر frame: `u32 LE header_len` + `u32 LE payload_len` + هدر JSON + payload. صوت داخل payload به صورت PCM f32 LE مونو است؛ متن، `segments` و `lines` در payload به صورت JSON UTF-8 هستند. مشخصات کامل در `docs/protocol.md`.

| جهت | type | فیلدها |
|---|---|---|
| engine→host | `hello` | protocol, id, version |
| host→engine | `load` | model_id, model_dir, params |
| engine→host | `ready` | output_rate |
| host→engine | `start` | job_id, params |
| host→engine | `audio_in` / `text_in` / `file_in` | job_id + (payload PCM f32 LE / payload JSON `{"text": ...}` / path) |
| host→engine | `end` / `cancel` | job_id |
| engine→host | `partial` | job_id + payload `{"committed": "...", "provisional": "..."}` |
| engine→host | `audio_out` | job_id, rate + payload PCM f32 LE |
| engine→host | `result` | job_id، chunk/final + payload JSON (`text`, `segments[]`, `lines[]`, `meta`) |
| engine→host | `progress`, `done`, `cancelled`, `error` | job_id, code, message |
| host→engine | `shutdown` | |

قواعد: سقف هدر 64KB و payload برابر 8MB؛ timeout برای `load` برابر 60 ثانیه؛ پس از crash یک restart خودکار و سپس خطا به UI؛ channelها bounded باشند؛ هر job دقیقاً یک پیام پایانی (`done` | `cancelled` | `error`) دارد؛ نتیجه بزرگ‌تر از 8MB با چند `result` و فیلدهای `chunk`/`final` تقسیم می‌شود.

### 3.3 Artifact و ارسال بین بخش‌ها
```sql
CREATE TABLE artifacts(
  id TEXT PRIMARY KEY, kind TEXT CHECK(kind IN('audio','text','image','pdf')),
  path TEXT, text TEXT, meta_json TEXT NOT NULL,
  parent_id TEXT REFERENCES artifacts(id), engine_id TEXT, created_at INTEGER NOT NULL);
```
- هر خروجی یک Artifact است و دکمه «ارسال به…» دارد.
- فهرست مقصدها از `accepts` هسته‌های نصب‌شده ساخته می‌شود.
- هر صفحه ورودی هم «دریافت از Library» دارد.
- host تبدیل sample rate و decode صوت را با `ffmpeg` انجام می‌دهد؛ رندر PDF با `pypdfium2` در host پایتون انجام می‌شود.
- **Pipeline** = زنجیره خطی ذخیره‌شدنی. سه preset: `mic → denoise → stt`، `ocr → tts`، `stt → tts`. خطا در هر مرحله خروجی مراحل قبل را حفظ می‌کند.

## 4. نکات پیاده‌سازی هر هسته

### STT (tinyasr)
- کد را از `vendor/tinyasr` و session worker ریپوی VoxaLocal بردار (commit `8d642644def2aa88ed47908db3bb71163f25b207`). اول `TINYASR_INTEGRATION.md` و `ARCHITECTURE.md` آن را بخوان.
- API پایه: `Models::load(Files{asr, vad})` و `Transcription::new(&models, &pcm16k, &["fa"], beam)` (پارامتر چهارم beam است؛ threads با `Models::set_threads`).
- رویدادهای `tail/open/commit` به `partial` (`committed`/`provisional`) و `result` نگاشت می‌شوند.
- `silero_vad.onnx` بین دو مدل مشترک است.
- منبع Shenava: `models/shenava-rizeh-v1.6.tzf` در VoxaLocal یا `Reza2kn/Shenava-Rizeh-v1.6`. برای نسخه 1 بدون KenLM.
- decode و resample فایل (شامل OGG Opus) در host پایتون با `ffmpeg` انجام می‌شود.

### TTS (pokka)
- dependency مستقیم به `rust/pokka-core` با commit pin‌شده (`bgub/pokka` commit `13eb32dabc2c258e466e2f7f9c36a4fe9d13f4f0`، crate `pokka-core` 1.0.5). نمونه استفاده: `rust/pokka-cli`.
- backend پیش‌فرض `cpu`؛ `wgpu` گزینه آزمایشی.
- مدل‌ها: `pokka-mini-q8` (162MB، پیش‌فرض) و `pokka-q8` (497MB). هر دو `fa` دارند.
- خروجی streaming و جمله‌به‌جمله؛ نرخ خروجی ۲۴۰۰۰ Hz است (از `config.json` و `pokka-core/src/config.rs`).
- `crates/fa-text`: اعداد، تاریخ شمسی، درصد، واحد پول و نیم‌فاصله را قبل از TTS به متن گفتاری تبدیل کن (normalizer داخلی pokka را برای فارسی فرض نگیر؛ برای `fa` فقط نیم‌فاصله را نگه می‌دارد).
- voice cloning از کلیپ 5 ثانیه‌ای فقط با تیک «اجازه صاحب صدا را دارم».
  - مسیر ورودی WAV در `rust/pokka-cli/src/main.rs` وجود ندارد (فقط token id می‌گیرد)؛ مسیر واقعی در پایتون است: `pokka/cli.py:146-148` → `pokka/inference/tts.py:124-162` → `rust/pokka-py/src/lib.rs:79` `encode_voice`.
  - در Rust: فایل ورودی در host با `ffmpeg` به f32 مونو ۲۴۰۰۰ Hz (حداکثر ۵ ثانیه) تبدیل و به هسته داده می‌شود؛ هسته با `pokka_core::mimi::MimiEncoder::from_file(bundle/model.safetensors)` و `encode(&samples_24k)` بردار `[frames, 32]` را می‌سازد (`voice_frames` = تعداد frameها؛ هر frame ۸۰ms).

### Denoise (DPDFNet)
- زمان build: `fast-dpdfnet optimize --mode t1 --model <مسیر محلی/baseline.onnx> --output-dir ./models`. خروجی `baseline_t1_fp32.onnx` و `baseline_t1_qint8.onnx` drop-in است و امضای tensor و metadata مدل اصلی را دارد.
- در runtime: crate رسمی `sherpa-onnx` 2.0.4 با `OnlineSpeechDenoiser` (stream) یا `OfflineSpeechDenoiser` (فایل) و مدل DPDFNet. STFT را دستی پیاده نکن.
- FP32 پیش‌فرض (طبق README حدود 13× سریع‌تر از real-time روی یک هسته x86). نسخه INT8 اختیاری.
- runtime اختصاصی chunk‌شده fast-dpdfnet پایتونی است و در نسخه 1 port نمی‌شود.
- مدل ورودی: `Ceva-IP/DPDFNet` `onnx/baseline.onnx` (commit `dd6818d00f50c836fed43a6243ebe49116de5964`) یا asset `speech-enhancement-models/dpdfnet_baseline.onnx` در releaseهای sherpa-onnx (هر دو metadata sherpa-onnx لازم را دارند؛ تأیید نهایی در کارت ۲).
- build بدون دانلود خودکار: آرشیو sherpa-onnx دار (`SHERPA_ONNX_ARCHIVE_DIR` یا `SHERPA_ONNX_LIB_DIR`) و کتابخانه ONNX Runtime (`ORT_LIB_PATH`) خارج از ریپو؛ جزئیات در `docs/architecture.md` §۱۴.
- UI: پخش A/B (قبل و بعد)، دو waveform، خروجی WAV.

### OCR (Bina)
- پایه: `Reza2kn/Bina-0.4-Microscopy-Rust` (commit `126d4cc09035b60b204cdb08fa1e68588fa36b8e`؛ کل pipeline به Rust، روی `ort = "=2.0.0-rc.15"`). تابع‌های `src/main.rs` را به lib تبدیل و با engine-sdk بپوشان.
- فایل‌ها: `reader.onnx`، `reader.int8.onnx`، `det_main.onnx`، `det_print.onnx`، `vocab.json`، `vocab_bidi.json`.
- `accepts` فقط `[{"type":"image"}]` است. PDF در host پایتون با `pypdfium2` در 200 DPI صفحه‌به‌صفحه به تصویر render می‌شود (قاعده عمومی host بر اساس `accepts`؛ بخش ۶.۳ `docs/architecture.md`).
- UI: تصویر با کادر خطوط، متن قابل ویرایش RTL، کلیک روی کادر خط را highlight کند.
- هشدار ثابت در UI: جدول‌ها ضعیف‌اند و علامت‌های `+ < >` ممکن است جا بیفتند.

## 5. UI
صفحه‌ها: `/stt`، `/denoise`، `/tts`، `/ocr`، `/pipelines`، `/library`، `/models`، `/settings`.
هر صفحه بخش: انتخاب هسته و مدل ← ورودی ← اجرا/لغو و progress ← خروجی ← «ارسال به…». همه متن‌ها RTL-aware با `dir="auto"` و فونت Vazirmatn داخل برنامه.
UI یک اپ React است که در مرورگر باز می‌شود و با FastAPI (HTTP + WebSocket) کار می‌کند. ضبط میکروفون فقط از طریق `getUserMedia` مرورگر روی `localhost` (Secure Context) و ارسال PCM با WebSocket انجام می‌شود؛ هیچ کتابخانه ضبط صدای native (cpal/sounddevice/libasound2) استفاده نمی‌شود.

## 6. کارت‌های کار (هر کارت به اندازه یک روز کاری)

| # | کار | خروجی مشخص | تعریف انجام‌شدن |
|---|---|---|---|
| 1 | Spike STT و TTS روی Linux/WSL | `spikes/stt`, `spikes/tts`, `docs/spikes.md` | هر دو مدل STT یک WAV فارسی را متن می‌کنند؛ pokka mini جمله فارسی می‌سازد؛ RTF و RAM ثبت شده. **کاربر کیفیت صدای فارسی را تأیید کند** |
| 2 | Spike Denoise و OCR روی Linux/WSL | `spikes/denoise`, `spikes/ocr` | WAV نویزی تمیز می‌شود؛ یک PNG و یک PDF دوصفحه‌ای (با pypdfium2 + Bina Rust) متن می‌شود؛ build لینوکسی Bina موفق |
| 3 | اسکلت monorepo و CI | ساختار §3، `.github/workflows/ci.yml` | دستورهای تأیید روی `ubuntu-latest` سبز (cargo + pytest + npm) |
| 4 | پروتکل و SDK | `crates/engine-protocol`, `crates/engine-sdk`, `engines/echo` | تست roundtrip، frame خراب، سقف اندازه، payload JSON، chunk >8MB |
| 5 | Python host: Registry، Supervisor، ProtocolClient | `apps/server/avakit/infrastructure/{registry,supervisor,protocol_client}.py` | کپی پوشه echo آن را بدون restart/rebuild نمایش می‌دهد؛ kill پروسه سرور/UI را نمی‌اندازد؛ restart خودکار یک‌بار |
| 6 | conformance و راهنما | `tools/engine-conformance`, `docs/add-engine.md` | echo همه تست‌های conformance (شامل >64KB، >8MB، cancel حین streaming، ارسال/دریافت هم‌زمان) را پاس می‌کند |
| 7 | ArtifactStore و Library | migration، APIهای FastAPI، صفحه `/library` | ساخت، پخش، حذف، نمایش زنجیره parent |
| 8 | ModelManager | APIها و صفحه `/models` | دانلود resume‌دار، بررسی SHA256، **import از فایل محلی**، پشتیبانی `.gz`، نمایش لایسنس |
| 9 | AudioIO در host پایتون | `apps/server/avakit/infrastructure/audio_io.py` (ffmpeg + pypdfium2) | هر ۵ فرمت صوتی با ffmpeg باز می‌شود؛ PDF چندصفحه‌ای در ۲۰۰ DPI رندر می‌شود |
| 10 | هسته tinyasr | `engines/tinyasr` | conformance سبز؛ partial زنده؛ تعویض بین دو مدل |
| 11 | صفحه STT و میکروفون مرورگر | `/stt`، خروجی SRT/TXT/JSON، WebSocket صوتی | فایل و میکروفون (`getUserMedia` روی `localhost`) کار می‌کنند؛ timestampهای SRT درست |
| 12 | هسته dpdfnet و صفحه | `engines/dpdfnet`, `tools/prepare-dpdfnet`, `/denoise` | A/B کار می‌کند؛ پردازش زنده (میکروفون مرورگر) سریع‌تر از real-time |
| 13 | هسته pokka و `fa-text` | `engines/pokka`, `crates/fa-text` | حداقل ۴۰ تست نرمال‌سازی؛ cancel در حین تولید؛ voice cloning از WAV |
| 14 | صفحه TTS | `/tts` | پخش قبل از پایان تولید شروع می‌شود؛ خروجی WAV |
| 15 | هسته OCR و صفحه | ریپوی جدا `avakit-engine-bina`, `/ocr` | نصب به صورت model pack از فایل zip؛ PDF ده‌صفحه‌ای با progress و cancel |
| 16 | Router و Pipelines | «ارسال به…»، `/pipelines` | سه preset تست end-to-end دارند |
| 17 | تنظیمات و پایداری | threads، مسیر مدل، لاگ، تنظیمات میکروفون مرورگر | unload هسته بیکار بعد از ۵ دقیقه؛ هیچ پروسه یتیم پس از بستن سرور (process group) |
| 18 | اجرای محلی، مستندات و پذیرش | `run.sh`, `README.md`, `LICENSE_NOTICES.md` | اجرا روی `127.0.0.1` و استفاده از مرورگر ویندوز روی `localhost`؛ چک‌لیست §۸ کامل |

وابستگی‌ها: 1 و 2 → 3 → 4 → 5 → 6؛ 7 تا 9 بعد از 5؛ هسته‌ها (10، 12، 13، 15) بعد از 6 و مستقل از هم؛ 11 بعد از 9 و 10؛ 14 بعد از 9 و 13؛ 16 بعد از همه هسته‌ها؛ 17 بعد از 16؛ 18 در پایان.

## 7. اجرای محلی
- سرور FastAPI/Uvicorn روی `127.0.0.1:<port>` (پیش‌فرض 8765)؛ UI build شده از `apps/web/dist` سرو می‌شود.
- کاربر `http://localhost:<port>` را در مرورگر باز می‌کند؛ در WSL2 پورت localhost به ویندوز forward می‌شود.
- داده کاربر در `~/.local/share/avakit` (یا `$XDG_DATA_HOME/avakit`): `engines/`, `models/`, `artifacts/`, `avakit.db`, `logs/`.
- اسکریپت اجرای محلی (`run.sh`) سرور را با venv پروژه بالا می‌آورد و آدرس را چاپ می‌کند؛ برای توقف SIGTERM به پروسه سرور ارسال می‌شود و supervisor همه پروسه‌های هسته را (process group) می‌بندد.
- بدون installer و code signing.

## 8. چک‌لیست پذیرش
- [x] با شبکه قطع، هر چهار بخش کار می‌کند (از مرورگر روی `localhost`). — تست‌های واقعی هر چهار موتور بدون شبکه اجرا شدند (`docs/progress.md`، کارت‌های ۱۰، ۱۲، ۱۳، ۱۵)؛ UI در Firefox محلی روی `localhost:8799` باز شد.
- [x] هسته جدید فقط با کپی پوشه اضافه می‌شود. — `test_copying_engine_folder_adds_engine_without_restart` (کپی پوشه echo در `data/engines/` + `POST /api/engines/scan`).
- [x] سه pipeline آماده اجرا می‌شوند. — سه preset پیش‌فرض + تست‌های pipeline در `test_api_card17.py` (`docs/progress.md` کارت ۱۶).
- [x] مسیر کاربری با حروف فارسی و فاصله مشکلی ندارد. — `test_persian_path_with_spaces`.
- [x] CPU بدون AVX2 خطای خوانا می‌دهد، نه crash. — `crates/engine-sdk/src/cpu.rs` (۶ تست واحد) + `test_engine_start_failure_shows_readable_reason_in_job_error`. شبیه‌سازی CPU بدون AVX2 با qemu در این محیط ممکن نبود.
- [x] crash هر هسته سرور و UI را نمی‌بندد. — `test_killed_idle_engine_is_restarted_by_next_job`, `test_engine_crash_mid_job_errors_job_restarts_once_and_server_stays_up`.
- [x] notices همه اجزا داخل برنامه دیده می‌شود (شامل لایسنس‌های PDFium/pypdfium2). — صفحه `/notices` (`GET /api/notices`، `GET /api/notices/file`).
- [ ] تأیید شنیداری کیفیت TTS توسط کاربر و تست میکروفون واقعی مرورگر با اجازه کاربر — نیازمند حضور کاربر.
- [ ] اجرای واقعی `tools/prepare-dpdfnet` (`fast-dpdfnet optimize --mode t1`) — نیازمند نصب پکیج `onnx` با اجازه کاربر (در `tools/prepare-dpdfnet/requirements.txt`).

## 9. ریسک‌ها
| ریسک | کشف | تصمیم در صورت وقوع (با کاربر) |
|---|---|---|
| کیفیت فارسی pokka کافی نیست | کارت 1 | هسته TTS دوم (مثلاً مدل‌های VITS فارسی در sherpa-onnx) |
| سرعت pokka روی CPU (WSL/لینوکس) کم است (benchmarkهای منتشرشده روی Apple M4 Pro است) | کارت 1 | mini به عنوان تنها پیش‌فرض یا wgpu |
| API داخلی pokka-core ناپایدار | کارت 1 | pin commit یا اجرای `pokka-cli` |
| مدل t1 با sherpa-onnx سازگار نبود | کارت 2 | استفاده از مدل اصلی DPDFNet |
| build بدون دانلود خودکار `sherpa-onnx-sys`/`ort-sys` شکست بخورد | کارت 3/10 | آرشیو sherpa-onnx و `ORT_LIB_PATH` را خارج ریپو قرار دادن (docs/architecture.md §14) |
| `ffmpeg` در دسترس نباشد | کارت 9 | خطای خوانا + راهنمای نصب (`sudo apt-get install -y ffmpeg`) |
| مرورگر ویندوز به سرویس WSL وصل نشود | کارت 18 | بررسی WSL2 localhost forwarding / تنظیم hostAddress |
| دسترسی به Hugging Face ممکن نیست | کارت 8 | import از فایل و mirror قابل تنظیم |
