# PLAN.md: استودیوی آفلاین صدا و متن (نام کاری: `avakit`)

## 1. محصول
اپ ویندوز (x64، ویندوز 10/11)، آفلاین، فارسی و انگلیسی، با الهام از [VoxaLocal](https://github.com/amirrezamortazavifard/VoxaLocal).

| بخش | ورودی | خروجی | هسته‌های اولیه |
|---|---|---|---|
| STT | میکروفون، فایل صوتی | متن + زمان‌بندی | tinyasr با `en-fa.tzf` (پیش‌فرض) و `shenava-rizeh-v1.6.tzf` |
| TTS | متن | صوت | pokka و pokka mini |
| Denoise | میکروفون، صوت | صوت تمیز | DPDFNet بهینه‌شده با fast-dpdfnet |
| OCR | تصویر، PDF | متن + کادر خطوط | Bina 0.4 Microscopy |

از VoxaLocal می‌گیریم: dictation سراسری (`Ctrl+Shift+B`) با پنجره شناور، رونویسی فایل (OGG/MP3/WAV/FLAC/M4A)، نمایش waveform، تاریخچه SQLite، خروجی SRT/TXT/JSON، نرمال‌ساز فارسی، Model Manager و سایدبار جمع‌شونده.

خارج از نسخه 1: macOS و Linux، مارکت آنلاین پلاگین، ویرایشگر گرافی pipeline، GPU.

## 2. لایسنس (قبل از انتشار حتماً رعایت شود)
| جزء | لایسنس | اثر |
|---|---|---|
| VoxaLocal، tinyasr، Shenava | GPL-3.0(-or-later) | کل پروژه `GPL-3.0-or-later` |
| Bina 0.4 (کد و وزن‌ها) | **CC BY-NC 4.0** | **استفاده غیرتجاری**؛ داخل installer قرار نگیرد |
| pokka | Apache-2.0 | attribution صداها و Mimi (CC-BY-4.0) |
| fast-dpdfnet / DPDFNet | Apache-2.0 | ذکر Ceva |
| Silero VAD | MIT | ذکر در notices |

هسته OCR یک «model pack» اختیاری است که کاربر خودش دانلود می‌کند و هشدار غیرتجاری می‌بیند. ترکیب کد NC با پروژه GPL ابهام حقوقی دارد؛ پس sidecar مربوط به OCR در ریپوی جدا و با لایسنس خود Bina نگه داشته و جدا از installer توزیع شود. اگر محصول تجاری است، این هسته باید عوض شود.

## 3. معماری

```
React UI (STT | Denoise | TTS | OCR | Library | Models | Settings)
        │ Tauri commands / events
Rust Host: EngineRegistry · Supervisor · JobQueue · Router · AudioIO · ArtifactStore · ModelManager
        │ Engine Protocol v1 (stdio)
 engine-tinyasr   engine-pokka   engine-dpdfnet   engine-bina
```

چرا پروسه جدا: sherpa-onnx و `ort` هر کدام ONNX Runtime خودشان را static link می‌کنند و در یک باینری احتمال تداخل دارند. همچنین crash یک مدل برنامه را نمی‌بندد، و هسته جدید (حتی غیر Rust) فقط یک پوشه است.

### ساختار ریپو
```
apps/desktop/{src, src-tauri}
crates/engine-protocol/      # typeها و framing
crates/engine-sdk/           # حلقه اصلی مشترک sidecarها
crates/fa-text/              # نرمال‌ساز فارسی
engines/{echo, tinyasr, pokka, dpdfnet}/
tools/engine-conformance/    # تست‌کننده هر هسته
tools/prepare-dpdfnet/       # اسکریپت Python فقط زمان build
docs/{protocol.md, add-engine.md, deps.lock.md, progress.md}
```

### 3.1 manifest هسته
مسیر: `%APPDATA%\avakit\engines\<id>\engine.json` (هسته‌های همراه installer از resources خوانده می‌شوند).

```json
{
  "protocol": 1,
  "id": "tinyasr",
  "version": "0.1.0",
  "kind": "stt",
  "exec": "engine-tinyasr.exe",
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
هر frame: `u32 LE header_len` + `u32 LE payload_len` + هدر JSON + payload باینری. صوت داخل payload به صورت PCM f32 LE مونو است.

| جهت | type | فیلدها |
|---|---|---|
| engine→host | `hello` | protocol, id, version |
| host→engine | `load` | model_id, model_dir, params |
| engine→host | `ready` | output_rate |
| host→engine | `start` | job_id, params |
| host→engine | `audio` / `text` / `file` | job_id + payload یا path |
| host→engine | `end` / `cancel` | job_id |
| engine→host | `partial` | job_id, text, stable |
| engine→host | `audio` | job_id, rate + payload |
| engine→host | `result` | job_id, text, segments[] یا lines[] |
| engine→host | `progress`, `done`, `error` | job_id, code, message |
| host→engine | `shutdown` | |

قواعد: سقف هدر 64KB و payload برابر 8MB؛ timeout برای `load` برابر 60 ثانیه؛ پس از crash یک restart خودکار و سپس خطا به UI؛ channelها bounded باشند.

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
- host تبدیل sample rate را با `rubato` انجام می‌دهد.
- **Pipeline** = زنجیره خطی ذخیره‌شدنی. سه preset: `mic → denoise → stt`، `ocr → tts`، `stt → tts`. خطا در هر مرحله خروجی مراحل قبل را حفظ می‌کند.

## 4. نکات پیاده‌سازی هر هسته

### STT (tinyasr)
- کد را از `vendor/tinyasr` و session worker ریپوی VoxaLocal بردار. اول `TINYASR_INTEGRATION.md` و `ARCHITECTURE.md` آن را بخوان.
- API پایه: `Models::load(Files{asr, vad})` و `Transcription::new(&models, &pcm16k, &["fa"], beam)` (پارامتر چهارم beam است؛ threads با `Models::set_threads`).
- رویدادهای `tail/open/commit` به `partial` و `result` نگاشت می‌شوند.
- `silero_vad.onnx` بین دو مدل مشترک است.
- منبع Shenava: `models/shenava-rizeh-v1.6.tzf` در VoxaLocal یا `Reza2kn/Shenava-Rizeh-v1.6`. برای نسخه 1 بدون KenLM.
- decode فایل (شامل OGG Opus) در host انجام می‌شود؛ کد VoxaLocal را reuse کن.

### TTS (pokka)
- dependency مستقیم به `rust/pokka-core` با commit pin‌شده. نمونه استفاده: `rust/pokka-cli`.
- backend پیش‌فرض `cpu`؛ `wgpu` گزینه آزمایشی.
- مدل‌ها: `pokka-mini-q8` (162MB، پیش‌فرض) و `pokka-q8` (497MB). هر دو `fa` دارند.
- خروجی streaming و جمله‌به‌جمله؛ نرخ نمونه را از خود کتابخانه بخوان.
- `crates/fa-text`: اعداد، تاریخ شمسی، درصد، واحد پول و نیم‌فاصله را قبل از TTS به متن گفتاری تبدیل کن (normalizer داخلی pokka را برای فارسی فرض نگیر).
- voice cloning از کلیپ 5 ثانیه‌ای فقط با تیک «اجازه صاحب صدا را دارم».

### Denoise (DPDFNet)
- زمان build: `fast-dpdfnet optimize --mode t1 --model baseline`. خروجی drop-in است و امضای tensor مدل اصلی را دارد.
- در runtime: crate رسمی `sherpa-onnx` با `OnlineSpeechDenoiser` و مدل DPDFNet. STFT را دستی پیاده نکن.
- FP32 پیش‌فرض (طبق README حدود 13× سریع‌تر از real-time روی یک هسته x86). نسخه INT8 اختیاری.
- runtime اختصاصی chunk‌شده fast-dpdfnet پایتونی است و در نسخه 1 port نمی‌شود.
- UI: پخش A/B (قبل و بعد)، دو waveform، خروجی WAV.

### OCR (Bina)
- پایه: `Reza2kn/Bina-0.4-Microscopy-Rust` (کل pipeline به Rust، روی `ort`). تابع‌های `src/main.rs` را به lib تبدیل و با engine-sdk بپوشان.
- فایل‌ها: `reader.onnx`، `reader.int8.onnx`، `det_main.onnx`، `det_print.onnx`، `vocab.json`، `vocab_bidi.json`.
- ورودی باینری آن تصویر است. PDF را با `pdfium-render` و `pdfium.dll` در 200 DPI صفحه‌به‌صفحه render کن.
- UI: تصویر با کادر خطوط، متن قابل ویرایش RTL، کلیک روی کادر خط را highlight کند.
- هشدار ثابت در UI: جدول‌ها ضعیف‌اند و علامت‌های `+ < >` ممکن است جا بیفتند.

## 5. UI
صفحه‌ها: `/stt`، `/denoise`، `/tts`، `/ocr`، `/pipelines`، `/library`، `/models`، `/settings`.
هر صفحه بخش: انتخاب هسته و مدل ← ورودی ← اجرا/لغو و progress ← خروجی ← «ارسال به…». همه متن‌ها RTL-aware با `dir="auto"` و فونت Vazirmatn داخل برنامه.

## 6. کارت‌های کار (هر کارت به اندازه یک روز کاری)

| # | کار | خروجی مشخص | تعریف انجام‌شدن |
|---|---|---|---|
| 1 | Spike STT و TTS روی ویندوز | `spikes/stt`, `spikes/tts`, `docs/spikes.md` | هر دو مدل STT یک WAV فارسی را متن می‌کنند؛ pokka mini جمله فارسی می‌سازد؛ RTF و RAM ثبت شده. **کاربر کیفیت صدای فارسی را تأیید کند** |
| 2 | Spike Denoise و OCR | `spikes/denoise`, `spikes/ocr` | WAV نویزی تمیز می‌شود؛ یک PNG و یک PDF دوصفحه‌ای متن می‌شود؛ build ویندوزی Bina موفق |
| 3 | اسکلت workspace و CI | ساختار §3، `.github/workflows/ci.yml` | دستورهای تأیید روی `windows-latest` سبز |
| 4 | پروتکل و SDK | `engine-protocol`, `engine-sdk`, `engines/echo` | تست roundtrip، frame خراب، سقف اندازه |
| 5 | Registry و Supervisor | `host/registry.rs`, `supervisor.rs` | کپی پوشه echo آن را بدون rebuild نمایش می‌دهد؛ kill پروسه UI را نمی‌اندازد |
| 6 | conformance و راهنما | `tools/engine-conformance`, `docs/add-engine.md` | echo همه تست‌ها را پاس می‌کند: load، job، cancel، ورودی خراب، shutdown |
| 7 | ArtifactStore و Library | migration، صفحه `/library` | ساخت، پخش، حذف، نمایش زنجیره parent |
| 8 | ModelManager | صفحه `/models` | دانلود resume‌دار، بررسی SHA256، **import از فایل محلی**، نمایش لایسنس |
| 9 | AudioIO | ضبط `cpal`، decode، `rubato`، پخش | 5 دقیقه ضبط بدون drop؛ هر 5 فرمت باز می‌شود |
| 10 | هسته tinyasr | `engines/tinyasr` | conformance سبز؛ partial زنده؛ تعویض بین دو مدل |
| 11 | صفحه STT | `/stt`، خروجی SRT/TXT/JSON | فایل و میکروفون کار می‌کنند؛ timestampهای SRT درست |
| 12 | Dictation سراسری | hotkey و پنجره شناور non-activating | در Notepad: شروع، Enter، copy؛ focus دزدیده نمی‌شود |
| 13 | هسته dpdfnet و صفحه | `engines/dpdfnet`, `prepare-dpdfnet` | A/B کار می‌کند؛ میکروفون زنده سریع‌تر از real-time |
| 14 | هسته pokka و `fa-text` | `engines/pokka`, `crates/fa-text` | حداقل 40 تست نرمال‌سازی؛ cancel در حین تولید |
| 15 | صفحه TTS | `/tts` | پخش قبل از پایان تولید شروع می‌شود؛ خروجی WAV |
| 16 | هسته OCR و صفحه | ریپوی جدا `avakit-engine-bina`, `/ocr` | نصب به صورت model pack از فایل zip؛ PDF ده‌صفحه‌ای با progress و cancel |
| 17 | Router و Pipelines | «ارسال به…»، `/pipelines` | سه preset تست end-to-end دارند |
| 18 | تنظیمات و پایداری | hotkey، میکروفون، threads، مسیر مدل، لاگ | unload هسته بیکار بعد از 5 دقیقه؛ هیچ پروسه یتیم پس از بستن (Windows Job Object) |
| 19 | Installer | NSIS `avakit_<ver>_x64-setup.exe` | نصب و اجرا روی VM تمیز؛ uninstall درست |
| 20 | پذیرش و انتشار | `LICENSE_NOTICES.md`, `README.md`, release | چک‌لیست §8 کامل |

وابستگی‌ها: 1 و 2 → 3 → 4 → 5 → 6؛ 7 تا 9 بعد از 5؛ هسته‌ها (10، 13، 14، 16) بعد از 6 و مستقل از هم؛ 17 بعد از همه هسته‌ها.

## 7. Installer
- Tauri bundler با target برابر `nsis`؛ sidecarها و DLLها به صورت resources؛ WebView2 با bootstrapper (نسخه offline installer برای سیستم بدون اینترنت).
- داخل installer: `en-fa.tzf`، `silero_vad.onnx`، مدل DPDFNet. بقیه از Model Manager یا فایل محلی.
- داده کاربر در `%APPDATA%\avakit`؛ uninstall درباره حذف آن سؤال کند.
- بدون code signing، SmartScreen هشدار می‌دهد؛ در README ذکر شود.

## 8. چک‌لیست پذیرش
- [ ] با شبکه قطع، هر چهار بخش کار می‌کند.
- [ ] هسته جدید فقط با کپی پوشه اضافه می‌شود.
- [ ] سه pipeline آماده اجرا می‌شوند.
- [ ] مسیر کاربری با حروف فارسی و فاصله مشکلی ندارد.
- [ ] CPU بدون AVX2 خطای خوانا می‌دهد، نه crash.
- [ ] crash هر هسته برنامه را نمی‌بندد.
- [ ] notices همه اجزا داخل برنامه دیده می‌شود.

## 9. ریسک‌ها
| ریسک | کشف | تصمیم در صورت وقوع (با کاربر) |
|---|---|---|
| کیفیت فارسی pokka کافی نیست | کارت 1 | هسته TTS دوم (مثلاً مدل‌های VITS فارسی در sherpa-onnx) |
| سرعت pokka روی CPU ویندوز کم است (benchmarkهای منتشرشده روی Apple M4 Pro است) | کارت 1 | mini به عنوان تنها پیش‌فرض یا wgpu |
| API داخلی pokka-core ناپایدار | کارت 1 | pin commit یا اجرای `pokka-cli` |
| مدل t1 با sherpa-onnx سازگار نبود | کارت 2 | استفاده از مدل اصلی DPDFNet |
| دسترسی به Hugging Face ممکن نیست | کارت 8 | import از فایل و mirror قابل تنظیم |
