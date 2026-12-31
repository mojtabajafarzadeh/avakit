# بازبینی کامل پروژه آواکیت (کد، تست‌ها، CI، مستندات)

تاریخ: بازبینی روی HEAD `2b7c164` (شاخه `main`).
روش: بررسی ایستای کد (خواندن کامل host پایتون، crateهای Rust، هسته‌ها، UI، تست‌ها، CI و مستندات). در این محیط شل/ترمینال در دسترس نیست، بنابراین هیچ‌کدام از دستورهای `cargo`/`pytest`/`npm` اجرا نشد و همه یافته‌ها از روی کد است؛ جاهایی که نتیجه‌گیری به رفتار زمان اجرا وابسته است، صریحاً ذکر شده.

---

## ۱. هدف پروژه (برداشت از کد و مستندات)

`avakit` یک استودیوی محلی و آفلاین صدا و متن روی Linux/WSL است: UI در مرورگر (React + Vite)، host با FastAPI + WebSocket + SQLite (`apps/server/avakit`)، و چهار بخش که خروجی هرکدام Artifact است و می‌تواند به بخش‌های دیگر فرستاده شود:

| بخش | هسته (sidecar) | ورودی → خروجی |
|---|---|---|
| STT | `engines/tinyasr` (مدل‌های `en-fa` و `shenava-rizeh-v1.6` + Silero VAD) | صوت/میکروفون → متن + segments |
| TTS | `engines/pokka` (pokka-mini-q8؛ اختیاری voice cloning) | متن → صوت 24kHz |
| Denoise | `engines/dpdfnet` (sherpa-onnx DPDFNet؛ offline/streaming) | صوت 16kHz → صوت تمیز |
| OCR | `engines/bina` (Bina 0.4 Microscopy، ONNX Runtime) | تصویر؛ PDF در host با pypdfium2 رندر می‌شود → متن + کادر خطوط |

اصول معماری: هر هسته یک پروسه جدا با Engine Protocol v1 روی stdin/stdout (`crates/engine-protocol`, `crates/engine-sdk`)، host هیچ کتابخانه inference ندارد، هسته جدید فقط با کپی پوشه اضافه می‌شود، UI فرم پارامترها و «ارسال به…» را از manifest می‌سازد، Router + Pipeline زنجیره‌ای، ModelManager با بررسی SHA-256 و بدون دانلود خودکار، ArtifactStore در SQLite + فایل، و امنیت API محلی (Host/Origin/token).

قضاوت کلی: معماری و لایه‌بندی تمیز است و بخش زیادی از آن (پروتکل، SDK، Registry/Supervisor، ArtifactStore، ModelManager، Pipeline، UI) با دقت نوشته شده. اما چند مسیر «هنگ ابدی» در host، ناهماهنگی نرخ میکروفون، و شکست CI/نصب تازه وجود دارد که باید قبل از استفاده واقعی رفع شوند.

---

## ۲. خلاصه یافته‌ها

| ID | شدت | حوزه | عنوان | محل اصلی |
|---|---|---|---|---|
| B1 | P0 | host | `audio_in` یک‌جا + استثنای `send_inputs` بلعیده می‌شود → job برای همیشه هنگ می‌کند و قفل هسته آزاد نمی‌شود | `supervisor.py:516-552, 690-703` |
| B2 | P0 | host | مهلت ۵ ثانیه‌ای cancel روی اولین `recv` اعمال نمی‌شود → اگر هسته پاسخ ندهد، job و shutdown سرور گیر می‌کنند | `supervisor.py:554-574` |
| H1 | P1 | نصب | `Pillow` و `pypdfium2` در `requirements.txt` نیستند → OCR PDF در نصب تازه با «internal error» شکست می‌خورد | `requirements.txt`, `audio_io.py:237-240`, `run.sh:19` |
| H2 | P1 | کارایی | `model_status` هر بار کل فایل‌های مدل را hash (و gz را باز) می‌کند؛ `/api/models` هر ۷۰۰ms و هر job این کار را تکرار می‌کند | `model_manager.py:325-381`, `job_runner.py:471-488` |
| H3 | P1 | host/UI | نرخ نمونه‌برداری میکروفون با نرخ مورد انتظار هسته هم‌خوان نیست → با `mic_sample_rate` غیر از ۱۶k صدای STT/Denoise خراب می‌شود | `websocket.py:101-116`, `job_runner.py:427-433` |
| H4 | P1 | CI/تست | CI پایتون قطعاً شکست می‌خورد: `cargo build --offline` بدون کش، تست‌های با مسیر ثابت `/home/amiram` بدون skip، تست notices وابسته به pypdfium2، و `${{ env.HOME }}` مشکوک | `.github/workflows/ci.yml`, `conftest.py:15-21`, `test_audio_io.py:18-19` |
| H5 | P1 | host | cancel روی job در صف: قبل از بررسی cancel، مدل resolve/بارگذاری می‌شود و ممکن است به‌جای `cancelled` خطا برگردد | `job_runner.py:498-508` |
| H6 | P1 | هسته | `dpdfnet.load` ناموفق مدل قبلی را پاک می‌کند ولی runtime و host هنوز حالت Loaded دارند → jobهای بعدی `invalid_state` | `engines/dpdfnet/src/main.rs:147-193`, `runtime.rs:338-376` |
| H7 | P1 | UI | بسته شدن `/ws/mic` پیش از `mic://started` (مثلاً توکن نامعتبر 4401) UI را برای همیشه در «در حال اتصال…» نگه می‌دارد | `useMicSession.ts:129-151` |
| H8 | P1 | UI | تنظیم `mic_language` هیچ اثری ندارد چون `params.language` همیشه از default پر است | `SttPage.tsx:123-126` |
| M1 | P2 | pipeline | انتخاب خودکار هسته، هسته بدون مدل (مثل `echo`) را به هسته دارای مدل نصب‌شده ترجیح می‌دهد | `pipeline_runner.py:26-44` |
| M2 | P2 | manifest | گزینه `reader.int8.onnx` در manifest باینا هست ولی فایلش در مدل نیست → انتخاب آن همیشه `model_not_found` | `engines/bina/engine.json:55`, `main.rs:943-949` |
| M3 | P2 | هسته | fallback «اولین فایل tzf/onnx» می‌تواند بی‌صدا مدل اشتباه را بارگذاری کند؛ `find_vad` تا ۴ سطح والد را می‌گردد | `engines/tinyasr/src/main.rs:59-85`, `engines/dpdfnet/src/main.rs:65-83` |
| M4 | P2 | هسته | cancel در tinyasr تا پایان `session.finish()`/`push` طول می‌کشد؛ host کل فایل را یک‌جا می‌فرستد | `engines/tinyasr/src/main.rs:166-200, 361-370` |
| M5 | P2 | host | `_engine_env` متغیر `AVAKIT_ALLOW_NO_AVX2` را حذف می‌کند → راه‌حل مستندشده برای CPU بدون AVX2 از داخل برنامه کار نمی‌کند | `supervisor.py:766-772` |
| M6 | P2 | کارایی | کارهای سنگین همگام در event loop: encode WAV artifact، decode صوت به لیست float، خواندن همگام upload | `job_runner.py:334-408, 562-576`, `uploads.py`, `routers/models.py:150-174` |
| M7 | P2 | تنظیمات | `preview_audio_rate` و `log_level` ذخیره می‌شوند ولی هیچ‌جا اعمال نمی‌شوند | `settings_store.py:33-34` |
| M8 | P2 | حافظه | `state.jobs` و `pipeline_runs` هرگز پاک نمی‌شوند و `/api/jobs` همه resultها را برمی‌گرداند | `job_runner.py:127,144`, `routers/jobs.py:136-139` |
| M9 | P2 | uploads | uploadها هرگز پاک‌سازی نمی‌شوند؛ `get()` نام اصلی فایل را از دست می‌دهد | `uploads.py:100-123` |
| M10 | P2 | UI/مدل | دانلود تک‌فایلی مدل state را `error: verification failed` می‌کند و UI نشان «خطا» می‌دهد | `model_manager.py:666-678`, `ModelsPage.tsx:24-25` |
| M11 | P2 | امنیت/دِو | `origin_allowed` با پورت نامعتبر ValueError می‌دهد (۵۰۰)؛ سرور dev وایت (5173) با Origin پورت دیگر ۴۰۳ می‌گیرد | `security.py:54-68`, `vite.config.ts:12` |
| M12 | P2 | UI | رویدادهای job (audio/partial) که پیش از دریافت پاسخ POST برسند دور ریخته می‌شوند | `useJobStream.ts:48-54, 113-136` |
| M13 | P2 | UI | `LibraryPicker` فیلتر قبلی را وقتی `kinds` عوض می‌شود نگه می‌دارد → انتخاب Artifact نامناسب | `LibraryPicker.tsx:25, 93-110` |
| M14 | P2 | مستندات/ابزار | `run.sh` هسته‌ها را build/نصب نمی‌کند؛ `package-lock.json` نیست؛ `deps.lock.md §4` با `package.json` نمی‌خواند؛ دستور `npm` ریشه در AGENTS.md کار نمی‌کند | `run.sh`, `docs/deps.lock.md:131-141`, `AGENTS.md` |
| L1..L12 | P3 | جزئی | progress fraction >1 در tinyasr، خواندن کل لاگ در حافظه، سقف ثابت mic، partial خالی در GET job، برچسب ثابت @16k در Waveform، dead code و… | بخش ۴ |

---

## ۳. شرح تفصیلی یافته‌های P0/P1

### B1 — `audio_in` یک‌جا و بلعیده‌شدن استثنای `send_inputs` → هنگ ابدی job

**محل:** `apps/server/avakit/infrastructure/supervisor.py`
- ارسال صوت: خطوط 516-529 (`payload = _struct.pack(f"<{len(samples)}f", *samples)` و یک `await self.send(...)`).
- ساخت تسک: خط 552 `input_task = asyncio.create_task(send_inputs())`.
- `finally`: خطوط 690-703 — فقط اگر `not input_task.done()` تسک را cancel/await می‌کند؛ اگر تسک **با استثنا تمام شده باشد** هیچ‌کس آن را await نمی‌کند.

**مشکل:** `encode_frame` در `protocol_client.py:33-40` اگر `len(payload) > MAX_PAYLOAD_BYTES` باشد `FrameError` می‌دهد. host کل صوت decodeشده را در **یک** فریم `audio_in` می‌فرستد. سقف ۸MB یعنی حداکثر `8,388,608 / 4 = 2,097,152` نمونه ≈ **۱۳۱ ثانیه در ۱۶kHz**. `max_audio_seconds` پیش‌فرض ۱۸۰۰ ثانیه است؛ پس هر فایل صوتی بلندتر از ~۲:۱۱ (WAV/MP3/… در STT یا Denoise) باعث می‌شود `send_inputs` با `FrameError` بمیرد. استثنا هرگز retrieve نمی‌شود (فقط یک warning «Task exception was never retrieved» در لاگ)، حلقه اصلی `_run_job` در `self.recv(ep, timeout=None)` منتظر می‌ماند و هسته هم منتظر `audio_in`/`end` است: **job هرگز پایانی ندارد**، `engine_lock` برای همیشه گرفته می‌ماند (jobهای بعدی همان هسته در صف می‌مانند) و `shutdown_all` هم روی همان قفل گیر می‌کند. `text_in` بزرگ‌تر از ۸MB (بخش ۳.۵ پروتکل) دقیقاً همین رفتار را دارد چون split نمی‌شود.

این هم خلاف `docs/protocol.md` §۳.۱ است («`audio_in` برای هر frame ≤ 100ms صوت… تا سقف 8MB هیچ‌گاه به آن نرسد») و هم برخلاف §۵.۱ («هیچ پیام داده‌ای به صورت خاموش drop نمی‌شود»).

**اصلاح پیشنهادی:**
1. در `send_inputs` برای `t == "audio"`، نمونه‌ها را به فریم‌های ≤ ۱۰۰ms (یا حداکثر ~۱MB) تکه کنید و هر تکه را با `await self.send(...)` بفرستید؛ `text_in` را هم مثل §۳.۵ روی مرز کاراکتر UTF-8 به payloadهای ≤ ۸MB تقسیم کنید (با احتساب سربار JSON).
2. استثنای تسک ورودی باید به حلقه اصلی برسد: یا `send_inputs` را با یک `asyncio.Queue`/`Future` خطا به حلقه اصلی وصل کنید، یا در `finally` اگر `input_task.done()` است `input_task.result()` را در try/except بگیرید و در صورت خطا job را با همان `DomainError`/`FrameError` (به‌عنوان `protocol_error`) پایانی کنید و در صورت لزوم هسته را kill کنید.
3. یک سقف زمانی/سایز صریح هم روی `audio_in` در `prepare_single_inputs` بگذارید تا خطای خوانا قبل از شروع job برگردد.
4. (اختیاری) ارسال صوت را به صورت streaming از ffmpeg انجام دهید تا RAM هم کم شود (به M6 هم مربوط است).

**تست تأیید:** تست واحد/یکپارچه با echo و یک WAV ۳ دقیقه‌ای (۱۶kHz) که job باید `done` شود؛ تست با `max_audio_seconds` بالا و فایل > ۸MB payload؛ تست متن > ۸MB؛ تست اینکه بعد از این jobها هسته سالم و `shutdown_all` تمام می‌شود.

---

### B2 — مهلت cancel (۵ ثانیه) روی اولین `recv` اعمال نمی‌شود

**محل:** `apps/server/avakit/infrastructure/supervisor.py:554-574`

```python
while terminal is None:
    timeout: float | None = None
    if cancel_deadline is not None:          # ۵۵۶
        timeout = max(0.0, cancel_deadline - time.monotonic())
        ...
    if overflow.is_set() and not cancel_sent: # ۵۶۲
        cancel_sent = True
        cancel_deadline = time.monotonic() + self.cancel_timeout
        ...
    if cancel_event is not None and cancel_event.is_set() and not cancel_sent:  # ۵۶۹
        cancel_sent = True
        cancel_deadline = time.monotonic() + self.cancel_timeout
        await self.send(ep, {"type": "cancel", "job_id": job_id})
    try:
        frame = await self.recv(ep, timeout=timeout)  # ۵۷۴ — timeout اینجا None است!
```

**مشکل:** در همان iterationی که `cancel` فرستاده می‌شود، `timeout` بالاتر از قبل از ست‌شدن `cancel_deadline` محاسبه شده و `None` است. `recv` با `timeout=None` تا ابد منتظر می‌ماند. یعنی اگر هسته به cancel پاسخ ندهد (همان سناریویی که مهلت ۵ ثانیه‌ای برایش نوشته شده)، host هیچ‌وقت kill/restart نمی‌کند و job هرگز `timeout` نمی‌گیرد؛ قفل هسته هم آزاد نمی‌شود و `shutdown_all` (`supervisor.py:176-184` که `engine_lock` را می‌گیرد) هنگام خروج سرور هم گیر می‌کند. مسیر `overflow` (خط ۵۶۲) هم عیناً همین ایراد را دارد.

**اصلاح پیشنهادی:** بعد از ست‌کردن `cancel_deadline` (در هر دو شاخه) `timeout` را دوباره محاسبه کنید، یا بهتر: محاسبه `timeout` را به بعد از بلوک‌های cancel/overflow منتقل کنید. همچنین `if timeout == 0.0` را به `<= 0` تغییر دهید و `recv` را طوری بنویسید که `timeout` صفر هم واقعاً timeout بدهد (در `recv` خط ۲۱۳ `if timeout` مقدار `0.0` را falsy می‌گیرد).

**تست تأیید:** یک هسته ساختگی (اسکریپت sh که `hello`/`ready` می‌دهد ولی به `cancel` پاسخ نمی‌دهد)؛ انتظار: job در ~۵ ثانیه با `timeout` پایانی شود، پروسه kill شود، job بعدی کار کند و `shutdown_all` سریع برگردد.

---

### H1 — نبود `Pillow` (و `pypdfium2`) در `requirements.txt` → OCR PDF در نصب تازه می‌شکند

**محل:** `apps/server/requirements.txt` (۱۰ خط)، `apps/server/avakit/infrastructure/audio_io.py:237-240` (`pil = bitmap.to_pil()`), `run.sh:19`.

**مشکل:** `render_pdf_pages` بعد از `import pypdfium2` از `bitmap.to_pil()` استفاده می‌کند که به **Pillow** نیاز دارد؛ `pypdfium2` هم وابستگی اجباری Pillow ندارد. `run.sh` در ساخت venv فقط `-r requirements.txt` و `pypdfium2==5.16.0` را نصب می‌کند، نه Pillow را. روی این دستگاه Pillow از قبل system-wide نصب است و دیده نمی‌شود، ولی روی نصب تازه (`--system-site-packages` بدون Pillow) هر job OCR با ورودی PDF در `to_pil()` با `ImportError` می‌میرد و در `run_job_task` به `except Exception` می‌افتد → job با `internal` / «internal error» تمام می‌شود (خطای گمراه‌کننده). ضمناً `pypdfium2` در `requirements.txt` نیست و CI هم آن را نصب نمی‌کند، پس همه تست‌های PDF در CI skip می‌شوند.

**اصلاح پیشنهادی:** `pypdfium2==5.16.0` و `Pillow` را به `requirements.txt` اضافه کنید (با نسخه pin مثل بقیه لایسنس‌ها/وابستگی‌ها) و در `run.sh` فقط `-r requirements.txt` را نصب کنید؛ در `render_pdf_pages` هم `ImportError` مربوط به PIL را به `PdfiumNotFoundError`/پیام خوانا تبدیل کنید.

**تست تأیید:** venv تازه بدون system-site-packages → `pip install -r requirements.txt` → OCR یک PDF دوصفحه‌ای.

---

### H2 — hash کامل مدل‌ها در هر `model_status` (کارایی)

**محل:** `apps/server/avakit/infrastructure/model_manager.py:325-381` (`_file_status` خط ۳۴۵: `verify_stored(target, spec)` بدون کش)، `model_status` خط ۳۶۰، `job_runner.py:471-488` (`resolve_model_dir` در هر job)، `ModelsPage.tsx:82-90` (poll هر ۷۰۰ms تا وقتی `active`).

**مشکل:** برای هر فایل موجود، `verify_stored` کل فایل را می‌خواند و SHA-256 می‌گیرد (و برای `.gz`هایی که `uncompressed_*` دارند حتی باز می‌کند). برای `pokka-mini-q8` (~۱۶۱MB، ۱۲ فایل) هر `GET /api/models` و هر job TTS کل ۱۶۱MB را hash می‌کند؛ این کار **همگام در event loop** انجام می‌شود. نتیجه: صفحه `/models` حین دانلود هر ۰٫۷ ثانیه دیسک/CPU را می‌سوزاند، هر job یک تأخیر اضافه دارد و WebSocketها/بقیه APIها هم معطل می‌شوند. برای مدل‌های بزرگ‌تر (pokka-q8 ~۵۰۰MB) بدتر است.

**اصلاح پیشنهادی:** کش وضعیت تأیید بر اساس `(path, size, mtime_ns)` (در حافظه + اختیاری در `model_state`)؛ `verify_stored` فقط وقتی فایل جدید/تغییرکرده باشد اجرا شود. `model_status` را به‌صورت async با `asyncio.to_thread` هم اجرا کنید تا event loop بلاک نشود. در UI هم poll را فقط تا وقتی download واقعاً در جریان است نگه دارید (الان `active` درست است ولی هر poll دوباره hash می‌کند).

**تست تأیید:** زمان `GET /api/models` روی pokka-mini-q8 قبل/بعد؛ تست اینکه تغییر محتوای فایل بدون تغییر size/mtime باعث invalid شدن کش نشود (یا mtime هم در کلید باشد).

---

### H3 — ناهماهنگی نرخ میکروفون با نرخ هسته

**محل:** `apps/server/avakit/presentation/websocket.py:101-116` (`rate = cfg.get("rate") or 16000` و `mic://started` با همان `rate`)، `apps/server/avakit/application/job_runner.py:427-433` (`t == "live"` → `rate = audio_target_rate(descriptor)`)، `SttPage.tsx:127-133`، `DenoisePage.tsx:168-174`، `settings_store.py:36` (`mic_sample_rate` 8000..48000).

**مشکل:** UI نرخ `mic_sample_rate` (از `/settings`) را به `/ws/mic` می‌دهد و مرورگر با همان نرخ ضبط/ریسمپل می‌کند؛ ولی host در `prepare_single_inputs` نرخ را نادیده می‌گیرد و فریم‌های زنده را با `audio_target_rate` هسته (۱۶۰۰۰ برای tinyasr و dpdfnet) برچسب می‌زند. اگر کاربر `mic_sample_rate` را مثلاً ۴۸۰۰۰ بگذارد، هسته صوت ۴۸k را ۱۶k می‌پندارد → STT/Denoise خروجی بی‌معنی می‌دهد (بدون هیچ خطایی). پیش‌فرض ۱۶۰۰۰ برای هسته‌های فعلی درست است، ولی تنظیم در `/settings` تبلیغ می‌شود و باید یا کار کند یا نباشد.

**اصلاح پیشنهادی:** در `/ws/mic` نرخ مؤثر را از manifest هسته (`audio_target_rate`) تعیین کنید و همان را در `mic://started` برگردانید تا مرورگر با آن ریسمپل کند (یا اگر نرخ درخواستی با نرخ هسته فرق دارد، در host با ffmpeg/resampler تبدیل کنید). `mic_sample_rate` را به «نرخ ترجیحی ضبط» تفسیر کنید که UI با آن ضبط می‌کند و host به نرخ هسته می‌رساند؛ یا آن را از تنظیمات حذف/غیرفعال کنید.

**تست تأیید:** تست `/ws/mic` با `rate=48000` و echo/هسته واقعی؛ انتظار: یا `mic://started.rate == 16000` یا job با ۴۸k درست کار کند (echo تعداد نمونه‌ها را می‌شمارد).

---

### H4 — CI پایتون شکست می‌خورد

**محل:** `.github/workflows/ci.yml` (job `python`، خطوط ۵۴-۸۸)، `apps/server/tests/conftest.py:15-21`، `apps/server/tests/test_infrastructure/test_audio_io.py:18-19, 28-84`، `apps/server/tests/test_presentation/test_api_acceptance.py:223-232`، `ci.yml:46-47, 51-52, 87-88`.

چند مشکل مستقل:
1. `conftest.py` فیکسچر `echo_binary` دستور `cargo build --offline -p engine-echo` را اجرا می‌کند. job `python` نه Rust را setup می‌کند و نه crates را fetch؛ روی runner تازه `~/.cargo/registry` خالی است، پس `--offline` با خطای «no matching package / attempting HTTP request» شکست می‌خورد و تقریباً همه تست‌های API (که echo لازم دارند) fail می‌شوند.
2. `test_audio_io.py` مسیر `/home/amiram/avakit-test/stt-fa.wav` و `/home/amiram/avakit-data/test-inputs/ocr-test-2page.pdf` را hardcode کرده و فقط به `ffmpeg_available()` skip می‌کند. روی هر ماشینی غیر از این دستگاه (و در CI) تست‌های `test_decode_wav_to_16k_returns_samples`، `test_decode_resamples_to_24k`، `test_decode_other_formats[4]`، `test_decode_enforces_max_seconds`، `test_decode_invalid_rate` با «audio file not found» fail می‌شوند.
3. `test_notices_file_read_and_traversal_rejected` فرض می‌کند pypdfium2 نصب است (`/api/notices/file` بدون آن ۴۰۴ می‌دهد) ولی `requirements.txt` آن را ندارد → fail.
4. `env: SHERPA_ONNX_ARCHIVE_DIR: ${{ env.HOME }}/...` و `ORT_LIB_PATH: ${{ env.HOME }}/...` در job `rust` (و `python`): `HOME` معمولاً در context `env` تعریف نشده و به رشته خالی تبدیل می‌شود؛ در آن صورت مسیر `/avakit-data/...` می‌شود و build شکست می‌خورد. باید از `$HOME` در خود `run:` یا `${{ runner.temp }}` استفاده کرد (این مورد را نمی‌توانم اینجا با اجرای Actions تأیید کنم، ولی ریسک بالایی دارد).
5. job `rust` فقط `cargo clippy/test` را اجرا می‌کند و هسته‌های واقعی (`tinyasr`, `pokka`, `dpdfnet`, `bina`) هیچ تستی در CI ندارند (تست‌هایشان بدون مدل‌ها skip می‌شوند).

**اصلاح پیشنهادی:** در job `python` قبل از pytest یک مرحله `cargo fetch` (یا حذف `--offline` در conftest و `cargo build` معمولی) اضافه کنید؛ مسیرهای تست را به فیکسچر/محیط (`AVAKIT_TEST_WAV`، `tmp_path` + ffmpeg ساخت صوت مصنوعی) تبدیل کنید و اگر فایل موجود نبود `pytest.skip` کنید؛ pypdfium2 و Pillow را در CI نصب کنید؛ `${{ env.HOME }}` را با `$HOME` جایگزین کنید؛ برای اطمینان یک بار workflow را روی GitHub اجرا و لاگ‌ها را ببینید.

**تست تأیید:** `act` یا اجرای واقعی workflow روی GitHub؛ همه سه job سبز.

---

### H5 — cancel روی job در صف/قبل از load

**محل:** `apps/server/avakit/application/job_runner.py:498-508`

```python
async with state.semaphore:
    job.status = JobStatus.RUNNING
    publish(...)
    descriptor = state.engines.get(job.engine_id)
    ...
    resolved_model_dir = resolve_model_dir(state, descriptor, model_id, model_dir)  # ۵۰۵
    cancel_event = state.job_cancel.setdefault(job.id, asyncio.Event())
    inputs = [await _resolve_artifact_input(state, i) for i in inputs]
```

**مشکل:** `cancel_job` فقط `cancel_event.set()` می‌کند. اگر job در صف باشد (سقف هم‌زمانی ۲) یا تازه از صف بیرون آمده باشد، `run_job_task` بدون نگاه به `cancel_event` اول مدل را resolve می‌کند (اگر مدل نصب نباشد `DomainError(model_not_found)` → job با **error** تمام می‌شود نه cancelled)، سپس هسته را spawn و مدل را load می‌کند و تازه بعد از `start` cancel می‌فرستد. یعنی: هزینه startup/load بی‌دلیل، احتمال خطای مدل به‌جای cancelled، و اگر cancel درست قبل از رسیدن نوبت باشد `start`/`load` بی‌مورد انجام می‌شود.

**اصلاح پیشنهادی:** در ابتدای `run_job_task` (قبل از acquire و بعد از acquire و قبل از resolve/load) `cancel_event.is_set()` را چک کنید و مستقیماً `job.status = CANCELLED` بگذارید (با رویداد terminal). در `load_and_run_job` هم قبل از `_load_unlocked` cancel را بررسی کنید.

**تست تأیید:** job کند روی echo (`delay_ms`) + job دوم در صف که بلافاصله cancel می‌شود؛ انتظار: status `cancelled` و هیچ engine load/spawn اضافه‌ای برای job دوم.

---

### H6 — desync حالت dpdfnet پس از load ناموفق

**محل:** `engines/dpdfnet/src/main.rs:147-193` (`self.denoiser = None; self.online = None;` قبل از ساخت مدل جدید)، `crates/engine-sdk/src/runtime.rs:338-376` (در خطای `load`، `state` تغییری نمی‌کند و `Loaded` می‌ماند)، `supervisor.py:290-310` (`ep.model_id`/`load_params` فقط در موفقیت عوض می‌شوند).

**مشکل:** سناریو: مدل A با پارامترهای قبلی load شده؛ job بعدی پارامتر load را عوض می‌کند (مثلاً `threads` یا `mode`)؛ host `load` می‌فرستد؛ `dpdfnet.load` مدل فعلی را `None` می‌کند و اگر ساخت مدل جدید شکست بخورد (مثلاً فایل مدل خراب/ناموجود) `error` برمی‌گردد. host خطا را به job می‌دهد ولی `ep.model_id` و `ep.load_params` را عوض نمی‌کند. runtime هم هنوز `Loaded` است. job بعدی با همان مدل/پارامترهای قبلی: host فکر می‌کند همین مدل load است → `load` نمی‌فرستد → `start` → هسته `denoiser.is_none()` → `invalid_state: engine not loaded` تا ابد (تا وقتی پارامترها عوض شوند یا پروسه restart شود). همین اتفاق برای `bina`/`tinyasr`/`pokka` رخ نمی‌دهد چون آنها مدل قبلی را تا موفقیت نگه می‌دارند.

**اصلاح پیشنهادی:** در `dpdfnet.load` مدل جدید را در متغیرهای محلی بسازید و فقط در صورت موفقیت `self.denoiser/self.online/self.mode/self.sample_rate` را جایگزین کنید. علاوه بر آن در runtime اگر `load` شکست خورد `state` را به `Starting` (یا «مدل نامعتبر») ببرید و در host `ep.model_id = None` کنید تا load بعدی اجباری شود.

**تست تأیید:** echo/dpdfnet: load موفق → load با پارامتر/مسیر خراب → job بعدی با پارامترهای اول باید یا reload کند و موفق شود، نه `invalid_state`.

---

### H7 — گیر کردن UI در «در حال اتصال…» وقتی سوکت `/ws/mic` قبل از `started` بسته شود

**محل:** `apps/web/src/hooks/useMicSession.ts:129-151` (`ws.onclose = () => { done(); }` بدون تغییر phase)، و `mic://error` (خطوط 206-213) که `done()` را صدا نمی‌زند.

**مشکل:** اگر سرور سوکت را با کد 4401 (توکن نامعتبر/منقضی) ببندد یا قبل از `mic://started` خطا بدهد و ببندد، `onclose` فقط promise را resolve می‌کند؛ `phase` در `'connecting'` می‌ماند. UI دکمه «در حال اتصال…» غیرفعال را برای همیشه نشان می‌دهد و دکمه «شروع ضبط» برنمی‌گردد (فقط با reload درست می‌شود). برای `mic://error` هم چون `done()` صدا زده نمی‌شود، تا `onclose` منتظر می‌ماند (سرور بلافاصله می‌بندد، پس معمولاً resolve می‌شود ولی وضعیت phase همچنان connecting است).

**اصلاح پیشنهادی:** در `onclose` اگر `phase === 'connecting'` بود `setState({ phase: 'closed', error: ... })` (با پیام خوانا برای کد 4401/4400) و در `mic://error` هم `done()` را صدا بزنید. در `start` بعد از `await` اگر `phase` هنوز connecting بود و خطایی هست، به closed بروید.

**تست تأیید:** باز کردن `/stt` با توکن اشتباه و زدن «شروع ضبط»: باید پیام خطا و دکمه فعال دیده شود.

---

### H8 — `mic_language` هیچ اثری ندارد

**محل:** `apps/web/src/pages/SttPage.tsx:123-126`

```ts
const p: Record<string, unknown> = cleanParams(params);
if (sel.engine.params.language && p.language === undefined && micSettings.mic_language) {
  p.language = micSettings.mic_language;
}
```

**مشکل:** `params` از `useEngineParams` همیشه defaultهای manifest را دارد؛ برای tinyasr `language: "fa"` پس `p.language` هرگز `undefined` نیست و `mic_language` اعمال نمی‌شود. تنظیم `/settings` تبلیغ می‌کند که زبان پیش‌فرض میکروفون است.

**اصلاح پیشنهادی:** منطق را روشن کنید: یا `mic_language` را به‌عنوان مقدار اولیه/override فرم زبان در حالت میکروفون استفاده کنید (مثلاً اگر کاربر پارامتر زبان را دستی عوض نکرده، از `mic_language` استفاده شود)، یا این تنظیم را حذف کنید. ساده‌ترین: در `startMic` اگر `p.language` برابر default manifest است و `mic_language` ست شده، همان را بگذارید.

**تست تأیید:** تنظیم `mic_language=en` و شروع ضبط STT؛ job باید با `language=en` اجرا شود (در `job.params` دیده می‌شود).

---

## ۴. یافته‌های P2 (متوسط)

- **M1 — انتخاب خودکار هسته در pipeline:** `pipeline_runner.py:37-39` اول روی همه کاندیدها می‌گردد و اگر هسته‌ای `models` نداشت (مثل `echo` که در تست‌ها/راهنما کپی می‌شود) همان را برمی‌گرداند، حتی اگر `tinyasr` با مدل نصب‌شده وجود داشته باشد. اصلاح: اول هسته‌هایی که مدلشان `complete` است، بعد هسته‌های بدون مدل، بعد بقیه. تست: echo + tinyasr نصب‌شده → preset `stt→tts` باید tinyasr را انتخاب کند.
- **M2 — manifest باینا:** `engines/bina/engine.json:55` گزینه `reader.int8.onnx` را در enum دارد ولی در `files` (خطوط 17-46) نیست و `main.rs:943-949` وجودش را چک می‌کند. یا فایل `reader.int8.onnx` با sha256 به مدل اضافه شود (نیاز به دانلود/تأیید کاربر) یا گزینه از enum حذف شود.
- **M3 — fallback مدل اشتباه:** `engines/tinyasr/src/main.rs:59-72` اگر `<model_id>.tzf` نبود اولین `.tzf` پوشه را برمی‌دارد؛ مثلاً درخواست `shenava-rizeh-v1.6` وقتی فقط `en-fa.tzf` هست، بی‌صدا `en-fa` را load می‌کند. `find_vad` (خطوط 74-85) تا ۴ سطح والد را برای `silero_vad.onnx` می‌گردد و ممکن است فایل بی‌ربطی در `~` پیدا کند. `engines/dpdfnet/src/main.rs:65-83` هم هر `.onnx` دیگری را برمی‌دارد. اصلاح: فقط نام دقیق `model_id` (یا نگاشت صریح در manifest) و برای VAD فقط `model_dir` (و در صورت نیاز مسیر مشترک صریح از host).
- **M4 — cancel کند در tinyasr:** `engines/tinyasr/src/main.rs:180-187` روی `WorkerMsg::End` (که `cancel()` هم از خط ۳۶۵ می‌فرستد) `session.finish()` کامل اجرا می‌شود و `handling` در آن هیچ چک cancel ندارد؛ `cancel()` تا پایان join می‌ماند. چون host کل فایل را یک frame می‌فرستد، `session.push` هم یک‌جا اجرا می‌شود و چک cancel فقط بین eventها/پیام‌هاست. برای فایل‌های بلند cancel می‌تواند از ۵ ثانیه بگذرد → host kill می‌کند. اصلاح: پیام `Cancel` جدا برای worker (بدون finish) + تکه‌تکه کردن push در worker با چک cancel + بستن سریع.
- **M5 — `AVAKIT_ALLOW_NO_AVX2`:** `supervisor.py:766-772` فقط `PATH, HOME, LANG, LC_ALL, TMPDIR, XDG_DATA_HOME, RAYON_NUM_THREADS` را پاس می‌دهد. README می‌گوید با `AVAKIT_ALLOW_NO_AVX2=1` می‌توان روی CPU بدون AVX2 اجرا کرد، ولی چون این متغیر به پروسه هسته نمی‌رسد، از داخل برنامه اثری ندارد. اصلاح: در `_engine_env` اگر `AVAKIT_ALLOW_NO_AVX2` در محیط host بود پاس شود (یا آن را در manifest/تنظیمات اضافه کنید).
- **M6 — کار سنگین همگام در event loop:** `job_runner.py:334-408` (`_save_artifacts` → `encode_f32_to_wav` روی همه نمونه‌ها در thread اصلی)، `job_runner.py:562-576` (`on_audio_out` هر تکه را base64 و publish می‌کند و `job.audio_out` لیست float پایتونی نگه می‌دارد؛ برای ۳۰ دقیقه صدا ~۲۸٫۸M شیء float ≈ صدها MB)، `audio_io.py:173-177` (بازگشت لیست float از decode)، `uploads.py:68-98` و `routers/models.py:150-174` (خواندن همگام آپلود در endpoint async). اصلاح: encode/ذخیره artifact در `asyncio.to_thread`، نگه‌داری نمونه‌ها در `array('f')`/numpy یا نوشتن تدریجی WAV، خواندن آپلود با `await upload.read()`/`run_in_threadpool`، و در نظر گرفتن سقف حافظه برای `job.audio_out`.
- **M7 — تنظیمات بی‌اثر:** `preview_audio_rate` (settings_store.py:33,50) هیچ‌جا خوانده نمی‌شود (پیش‌نمایش همیشه با نرخ هسته است) و `log_level` (خط ۳۴) روی logging اعمال نمی‌شود. یا پیاده‌سازی شوند یا از `KNOWN_KEYS`/UI حذف شوند.
- **M8 — رشد بی‌پایان حافظه:** `state.jobs` (job_runner.py:127) و `state.pipeline_runs` (خط ۱۴۴) هرگز prune نمی‌شوند؛ `/api/jobs` (routers/jobs.py:136-139) همه jobها با کل `result` (مثلاً متن ۴٫۵MB تست big8m) را برمی‌گرداند. اصلاح: نگه‌داری N job آخر یا حذف resultهای بزرگ از لیست، و prune pipeline_runs.
- **M9 — uploads:** `UploadStore.cleanup_older_than` (uploads.py:114-123) هیچ‌جا صدا زده نمی‌شود (فایل‌های آپلودی برای همیشه در `data/uploads` می‌مانند)؛ `get()` (خط ۱۰۰-۱۰۸) نام اصلی را با `file.<ext>` عوض می‌کند و `content_type` را None برمی‌گرداند (نام اصلی در `Upload.name` ذخیره شده ولی در `get` استفاده نمی‌شود). اصلاح: صدا زدن دوره‌ای cleanup (مثلاً در حلقه idle یا در `uploads` router) و ذخیره متادیتای نام در کنار فایل.
- **M10 — state نادرست بعد از دانلود تک‌فایلی:** `model_manager.py:666-678`: اگر فقط یک فایل از مدل چندفایلی دانلود شود، `status.complete` False است و `_set_state(..., "error", ..., error="verification failed")` ست می‌شود؛ UI (ModelsPage.tsx:24-25) نشان «خطا» و «آخرین خطا: verification failed» نشان می‌دهد در حالی که چیزی خراب نیست. اصلاح: اگر `problem` None بود و فقط فایل‌ها ناقص‌اند، state را `partial`/`idle` بگذارید (یا error را فقط وقتی `status.problem` هست ست کنید).
- **M11 — Origin:** `security.py:54-68`: `u.port` روی پورت نامعتبر (مثل `Origin: http://localhost:abc`) `ValueError` می‌دهد و middleware ۵۰۰ برمی‌گرداند (باید ۴۰۳). همچنین در حالت dev (`vite` روی 127.0.0.1:5173 با proxy به 8765) درخواست‌های mutating هدر `Origin: http://127.0.0.1:5173` دارند و `u.port != settings.port` → ۴۰۳؛ پس `npm run dev` عملاً کار نمی‌کند. اصلاح: try/except دور `u.port`، و در `origin_allowed` پورت‌های dev را مجاز کنید یا در vite proxy هدر Origin را بازنویسی کنید.
- **M12 — race رویدادهای اولیه job:** `useJobStream.ts:48-54` تا وقتی `jobIdRef.current` ست نشده (بعد از پاسخ POST) همه رویدادها را دور می‌ریزد؛ `getJob` بعدی فقط snapshot می‌گیرد و chunkهای `job://audio` و `job://partial` از دست می‌روند (برای TTS کوتاه ممکن است `wavBlob` ناقص/خالی باشد). اصلاح: بافر رویدادها تا ست‌شدن id و replay، یا گرفتن `text`/`audio` از job پس از terminal (الان artifact هست، ولی پخش زنده/Blob کامل نمی‌شود).
- **M13 — LibraryPicker:** `LibraryPicker.tsx:25` `filter` را فقط در mount از `kinds[0]` می‌گیرد و وقتی `kinds` عوض شود (مثلاً تغییر pipeline انتخاب‌شده در `/pipelines`) به‌روز نمی‌شود؛ `load(filter)` نوع قدیمی را می‌گیرد. اصلاح: `useEffect` برای ریست `filter` وقتی `kinds` عوض می‌شود یا `filter` را از `kinds.includes(filter) ? filter : kinds[0]` مشتق کنید.
- **M14 — ابزار/مستندات:**
  - `run.sh` فقط host را بالا می‌آورد؛ هیچ مرحله‌ای برای build و کپی باینری‌ها + `engine.json` به `~/.local/share/avakit/engines/<id>/` ندارد. بعد از clone تازه، UI «هیچ هسته‌ای یافت نشد» نشان می‌دهد و README هم دستور نصب هسته‌ها را نمی‌دهد (فقط می‌گوید پوشه را کپی کنید). یک اسکریپت `install-engines.sh` یا بخش صریح در README لازم است.
  - `apps/web/package-lock.json` وجود ندارد → `npm install` در CI و نصب کاربر غیرقابل تکرار است.
  - `docs/deps.lock.md:131-141` نسخه‌های قدیمی (React 18، Tailwind 3، Vite 6، TS 5.6، lucide-react) را ثبت کرده ولی `apps/web/package.json` روی React 19.3.1، Tailwind 4.3.3، Vite 8.3.8، TS 5.9.3 است و lucide-react استفاده نمی‌شود.
  - دستور تأیید `npm run lint && npm run build` در AGENTS.md از ریشه اجرا نمی‌شود (package.json ریشه وجود ندارد)؛ README درست می‌گوید `cd apps/web`.
  - `docs/protocol.md §5.1` معماری سه‌threadی host با `control_tx`/`data_tx` و اولویت cancel را توصیف می‌کند، ولی پیاده‌سازی فعلی asyncio تک‌پروسه‌ای با یک lock برای هر هسته است (نه باگ، ولی مستند با کد نمی‌خواند).

---

## ۵. یافته‌های P3 (جزئی)

- **L1:** `engines/tinyasr/src/main.rs:142` `job.progress(end.max(0.0), None)` مقدار ثانیه را به‌جای fraction در `0..1` می‌فرستد (خلاف `docs/protocol.md §3.2`).
- **L2:** `presentation/routers/settings.py:108` کل فایل لاگ را در حافظه می‌خواند و بعد tail می‌گیرد؛ برای لاگ بزرگ کند/پرمصرف است. از انتهای فایل بخوانید.
- **L3:** `presentation/websocket.py:26` سقف `MAX_MIC_TOTAL_BYTES` بر مبنای ۱۶kHz ثابت است ولی نرخ تا ۴۸k پذیرفته می‌شود (خط ۱۰۴) → در ۴۸k سقف زودتر پر می‌شود.
- **L4:** `presentation/routers/models.py:104-108` با `wait=true` و مدل بدون فایل، `if not spec.files` بعد از await بررسی می‌شود و ۲۰۰ برمی‌گردد نه ۴۰۰.
- **L5:** `crates/fa-text` ساعت «12:30» را «دوازده:سی» می‌کند (تست `digits.rs:230`) و `units_to_words` همه فاصله‌های دوگانه متن را جمع می‌کند؛ محدودیت کیفیت TTS فارسی است.
- **L6:** `engines/pokka/src/main.rs:318,343-345` متغیر `stop` مرده است (`if stop { let _ = &mut stop; }`).
- **L7:** `useJobStream.ts:81-84` و `96-105` (`onTerminal` از WS و از poll) ممکن است دوبار صدا زده شود.
- **L8:** در حین اجرای job، `GET /api/jobs/{id}` فیلد `partial` را خالی نشان می‌دهد چون `job.partial_committed` فقط در پایان job از `last_res` ست می‌شود (`job_runner.py:618-619`).
- **L9:** `OcrPage.tsx:382` textarea خروجی همیشه `dir="rtl"` است حتی برای متن انگلیسی؛ PLAN می‌گوید `dir="auto"`.
- **L10:** `components/Waveform.tsx:71` برچسب مدت را همیشه با `@16k` حساب می‌کند؛ برای خروجی ۲۴k TTS/Denoise نادرست است.
- **L11:** `application/exports.py:89-104` (`wav_bytes_from_f32`) کپی `audio_io.encode_f32_to_wav` است؛ یکی را نگه دارید.
- **L12:** `infrastructure/audio_io.py:96` (`ffprobe_duration`) استفاده‌ای ندارد؛ در `run_job_task` هم پارامتر `tmp_dir` در `prepare_single_inputs` بی‌استفاده است.

---

## ۶. پلن اصلاح (فازبندی‌شده)

### فاز ۰ — رفع هنگ‌ها (بحرانی، تقریباً ۱ روز)
1. **B1:** تکه‌کردن `audio_in` (≤۱۰۰ms/≤۱MB) و `text_in` (>۸MB) در `supervisor.py` + رساندن استثنای `send_inputs` به حلقه اصلی و پایانی‌کردن job (و kill در صورت لزوم).
2. **B2:** محاسبه `timeout` بعد از ست‌شدن `cancel_deadline`، پشتیبانی `timeout<=0` در `recv`، و تست‌های regression:
   - WAV ۳ دقیقه‌ای → `done` (نه hang)؛
   - هسته ساختگی که به cancel پاسخ نمی‌دهد → `timeout` در ~۵s و kill؛
   - `shutdown_all` بعد از این سناریوها برمی‌گردد.
3. اجرای `cargo fmt/clippy/test` + `pytest` + `npm run lint && npm run build` و ثبت خروجی در `docs/progress.md`.

### فاز ۱ — پایدارسازی نصب و هسته‌ها (۱ تا ۲ روز)
4. **H1:** افزودن `pypdfium2==5.16.0` و `Pillow` به `requirements.txt`؛ ساده‌کردن `run.sh`؛ خطای خوانا در نبود Pillow.
5. **H5:** چک cancel قبل از acquire/resolve/load در `run_job_task`.
6. **H6:** ساخت اتمیک مدل در `dpdfnet.load` + برگرداندن state در runtime پس از load ناموفق (و `ep.model_id=None` در host).
7. **H3 + H8 + H7:** هم‌خوان‌کردن نرخ میکروفون با manifest، اعمال `mic_language`، و اصلاح `useMicSession` برای `onclose`/`mic://error`.
8. **M4 + M5:** cancel سریع tinyasr (پیام Cancel جدا، چک cancel در push/finish) و پاس‌دادن `AVAKIT_ALLOW_NO_AVX2` در `_engine_env`.
9. **M2/M3:** حذف گزینه `reader.int8.onnx` از manifest (یا افزودن فایل با تأیید کاربر)؛ حذف fallback «اولین فایل» در tinyasr/dpdfnet و محدودکردن `find_vad` به `model_dir`.
10. تست‌های جدید برای هر مورد و ثبت در `docs/progress.md`.

### فاز ۲ — CI و تست‌ها (۱ روز)
11. **H4:** اصلاح `ci.yml` (جایگزینی `${{ env.HOME }}` با `$HOME`، `cargo fetch`/build قبل از pytest، نصب pypdfium2/Pillow)، حذف مسیرهای ثابت `/home/amiram` از تست‌ها (فیکسچر با ffmpeg یا `skipif`)، و افزودن تست‌های وابسته به pypdfium2 به CI.
12. **H2:** کش تأیید فایل مدل بر اساس `(size, mtime_ns)` و اجرای hash در thread جدا.
13. **M10:** state `partial`/`idle` به‌جای `error` برای مدل ناقص.
14. **M14 (بخشی):** تولید `package-lock.json`، افزودن مرحله build/install هسته‌ها (`install-engines.sh`) و به‌روزرسانی README/AGENTS.

### فاز ۳ — کیفیت، کارایی و UX (۲ تا ۳ روز)
15. **M1، M6، M7، M8، M9، M11، M12، M13** و موارد **L1..L12**.
16. به‌روزرسانی `docs/deps.lock.md §4` (نسخه‌های واقعی npm)، هم‌راستا کردن `docs/protocol.md §5.1` با پیاده‌سازی یا برعکس.
17. اجرای کامل چک‌لیست پذیرش PLAN §8 (تأیید شنیداری TTS و میکروفون واقعی همچنان نیازمند حضور کاربر است).

**وابستگی‌ها:** فاز ۰ به هیچ چیز وابسته نیست و باید اول انجام شود چون روی هر تست/استفاده بلندمدت اثر می‌گذارد. فاز ۱ و ۲ مستقل از هم‌اند. فاز ۳ بعد از تثبیت.

---

## ۷. مواردی که قابل تأیید نبود

- در این محیط شل/ترمینال نیست؛ هیچ‌کدام از دستورهای `cargo`، `pytest`، `npm` یا workflow واقعی GitHub Actions اجرا نشد. یافته‌های CI (به‌ویژه رفتار `${{ env.HOME }}`) از روی متن workflow و رفتار شناخته‌شده GitHub Actions است و باید با یک اجرای واقعی تأیید شود.
- رفتار `pypdfium2.PdfBitmap.to_pil()` بدون Pillow (H1) از روی دانش کتابخانه است؛ با نصب در venv تازه قابل تأیید است.
- تأیید شنیداری کیفیت TTS و تست میکروفون واقعی مرورگر (طبق PLAN §8) همچنان باز است.
- تست‌های واقعی هسته‌ها (tinyasr/pokka/dpdfnet/bina) فقط روی سیستمی که مدل‌های `~/avakit-data/models` را دارد اجرا می‌شوند و در CI پوشش ندارند.

## ۸. نقاط قوت (برای ثبت)

- جداسازی معماری (domain/application/infrastructure/presentation) و تست `test_layering.py` که وابستگی‌های ممنوع را می‌گیرد.
- پروتکل و SDK با تست‌های خوب (roundtrip، سقف‌ها، cancel، shutdown، >8MB) و ابزار conformance.
- امنیت API محلی (بررسی Host/Origin/token، عدم افشای جزئیات خطا، اعتبارسنجی idها و مسیرها) و مدیریت مدل با SHA-256 و resume.
- مدیریت خطا با کدهای پایدار و envelope یکسان `{code, message}` و UI کامل با پیام‌های فارسی.

---

## ۹. وضعیت رفع اشکالات (اعمال‌شده روی همین working tree)

در این مرحله موارد زیر در کد اصلاح شدند. **این محیط شل ندارد؛ بنابراین هیچ‌کدام از دستورهای تأیید (`cargo fmt/clippy/test`، `pytest`، `npm run lint && npm run build`) اینجا اجرا نشده‌اند** و باید روی سیستم Linux/WSL اجرا و نتیجه در `docs/progress.md` ثبت شود.

| ID | اصلاح اعمال‌شده | فایل‌ها |
|---|---|---|
| B1 | `audio_in` به فریم‌های ≤۱۰۰ms تکه می‌شود (بر اساس نرخ)؛ `text_in` بزرگ‌تر از سقف روی مرز کاراکتر UTF-8 تقسیم می‌شود (`text_payload_chunks`)؛ خطای تسک ارسال ورودی از طریق `input_failed` به حلقه خواندن می‌رسد، هسته بسته می‌شود و job با خطای واضح پایانی می‌یابد (نه هنگ) | `infrastructure/supervisor.py` |
| B2 | مهلت cancel بعد از ارسال `cancel` محاسبه می‌شود، `asyncio.wait` با `timeout` واقعی اعمال می‌شود، انتظار روی `cancel_event` هم بیدار می‌شود (هسته ساکت هم cancel می‌پذیرد)، و `recv` مقدار `timeout<=0` را درست timeout می‌کند | `infrastructure/supervisor.py` |
| H1 | `pypdfium2==5.16.0` و `Pillow` به `requirements.txt` اضافه شد؛ `run.sh` ساده شد؛ نبود Pillow در رندر PDF خطای خوانا می‌دهد | `requirements.txt`, `run.sh`, `infrastructure/audio_io.py` |
| H2 | کش تأیید فایل مدل بر اساس `(size, mtime_ns, sha256, uncompressed_sha256)`؛ invalidate صریح پس از download/import/zip | `infrastructure/model_manager.py` |
| H3 | `/ws/mic` نرخ را از manifest هسته (`audio_target_rate`) تعیین و در `mic://started` اعلام می‌کند؛ UI دیگر نرخ دلخواه نمی‌فرستد و تنظیم بی‌اثر `mic_sample_rate` حذف شد | `presentation/websocket.py`, `SttPage.tsx`, `DenoisePage.tsx`, `useMicSettings.ts`, `settings_store.py`, `SettingsPage.tsx` |
| H4 | `ci.yml`: `$HOME` در `run` (به‌جای `${{ env.HOME }}`)، نصب Rust و `cargo build -p engine-echo` در job پایتون، حذف `--offline` از conftest؛ تست‌های `test_audio_io` خودکفا (WAV ساختگی در نبود فایل، skip PDF در نبود فایل)؛ تست‌های واقعی هسته در نبود WAV skip می‌کنند | `.github/workflows/ci.yml`, `tests/conftest.py`, `test_audio_io.py`, `test_engines_card2.py`, `test_engines_real.py`, `test_api_card17.py` |
| H5 | چک cancel قبل از acquire سِمَافور و بلافاصله بعد از آن؛ job لغوشده در صف بدون spawn/load با `cancelled` بسته می‌شود | `application/job_runner.py` |
| H6 | `dpdfnet.load` مدل جدید را اتمیک جایگزین می‌کند؛ runtime پس از load ناموفق `Starting` می‌شود؛ host پس از خطای `load` وضعیت loaded را پاک می‌کند تا job بعدی دوباره load بفرستد | `engines/dpdfnet/src/main.rs`, `crates/engine-sdk/src/runtime.rs`, `infrastructure/supervisor.py` |
| H7 | `onclose` در فاز `connecting` به `closed` با پیام خطا (۴۴۰۱/۴۴۰۰) می‌رود و `mic://error` هم promise را آزاد می‌کند | `useMicSession.ts` |
| H8 | `mic_language` برای هسته‌هایی که پارامتر `language` دارند در حالت میکروفون اعمال می‌شود | `SttPage.tsx` |
| M1 | انتخاب خودکار هسته ابتدا هسته با مدل نصب‌شده را برمی‌گزیند، سپس هسته دارای مدل، سپس بدون مدل | `application/pipeline_runner.py` |
| M2 | گزینه `reader.int8.onnx` که فایلش در مدل نبود از manifest باینا حذف شد | `engines/bina/engine.json` |
| M3 | حذف fallback «اولین tzf/onnx» در tinyasr و dpdfnet؛ `find_vad` فقط در `model_dir` | `engines/tinyasr/src/main.rs`, `engines/dpdfnet/src/main.rs` |
| M4 | پیام `Cancel` جدا برای worker تینی‌اسر (بدون `finish()` کامل)؛ تکه‌بندی ۱۰۰ms هم cancel را سریع می‌کند | `engines/tinyasr/src/main.rs` |
| M5 | `AVAKIT_ALLOW_NO_AVX2` به محیط هسته‌ها پاس می‌شود | `infrastructure/supervisor.py` |
| M6 | ذخیره artifact در `asyncio.to_thread`؛ `Job.audio_out` از `array('f')` به‌جای لیست float (حافظه ~۸ برابر کمتر) | `application/job_runner.py`, `domain/job.py` |
| M7 | تنظیمات بی‌اثر `preview_audio_rate`، `log_level` و `mic_sample_rate` حذف شدند (schema/store/UI/تست) | `settings_store.py`, `SettingsPage.tsx`, `test_api_card17.py` |
| M8 | سقف ۲۰۰ job و ۵۰ pipeline run در حافظه (قدیمی‌ترین پایانی‌ها حذف می‌شوند) | `application/job_runner.py`, `application/pipeline_runner.py` |
| M9 | پاک‌سازی uploadهای قدیمی‌تر از ۲۴ ساعت هر ۱۰ دقیقه در حلقه پس‌زمینه؛ نام/نوع اصلی فایل در `.meta.json` نگه داشته می‌شود | `application/job_runner.py`, `infrastructure/uploads.py` |
| M10 | state مدل ناقص `partial` می‌شود (نه `error: verification failed`) و UI نشان «ناقص» دارد | `infrastructure/model_manager.py`, `ModelsPage.tsx` |
| M11 | پورت نامعتبر Origin دیگر ۵۰۰ نمی‌دهد؛ Originهای loopback با هر پورتی (از جمله Vite روی ۵۱۷۳) مجاز شدند | `presentation/security.py` |
| M12 | رویدادهای زودرس job (پیش از پاسخ POST) بافر و پس از دریافت id بازپخش می‌شوند | `useJobStream.ts` |
| M13 | فیلتر `LibraryPicker` با تغییر `kinds` به fallback معتبر برمی‌گردد | `LibraryPicker.tsx` |
| M14 | بخش نصب هسته‌ها در README؛ به‌روزرسانی جدول frontend در `docs/deps.lock.md`؛ `package-lock.json` هنوز تولید نشده (نیاز به `npm install`) | `README.md`, `docs/deps.lock.md` |
| L1 | `progress` با fraction>1 در tinyasr حذف شد | `engines/tinyasr/src/main.rs` |
| L2 | خواندن لاگ فقط از انتهای فایل (حداکثر ۴MB انتهایی) | `presentation/routers/settings.py` |
| L3 | سقف mic بر اساس نرخ negotiateشده (۳۰ دقیقه) | `presentation/websocket.py` |
| L4 | مدل بدون فایل با `wait=true` هم ۴۰۰ می‌دهد | `presentation/routers/models.py` |
| L6 | متغیر مرده `stop` در pokka حذف شد | `engines/pokka/src/main.rs` |
| L7 | `onTerminal` حداکثر یک بار برای هر job صدا زده می‌شود | `useJobStream.ts` |
| L8 | `GET /api/jobs/{id}` متن partial زنده را در حین اجرا نشان می‌دهد | `application/job_runner.py` |
| L9 | textarea خروجی OCR `dir="auto"` شد | `OcrPage.tsx` |
| L10 | برچسب زمان Waveform با نرخ واقعی خروجی (prop `rate`) | `Waveform.tsx`, `DenoisePage.tsx` |
| L11 | `wav_bytes_from_f32` به `encode_f32_to_wav` واگذار شد (حذف کد تکراری) | `application/exports.py` |

**تست‌های جدید اضافه‌شده:** تکه‌بندی صدای >۸MB با echo و تکه‌بندی متن >۸MB (`test_supervisor.py`)، مهلت cancel با هسته ساختگی که پاسخ نمی‌دهد (`test_supervisor.py`)، نرخ negotiateشده `/ws/mic` (`test_ws_mic.py`).

**باقی‌مانده‌ها (پس از دور دوم — بخش ۱۰):** `package-lock.json` نیاز به `npm install` دارد؛ تأیید شنیداری TTS و تست میکروفون واقعی همچنان نیازمند کاربر است؛ تست‌های واقعی هسته‌ها در CI پوشش ندارند (مدل‌ها در git نیستند).

---

## ۱۰. دور دوم: رفع باقی‌مانده‌ها

| مورد | اصلاح اعمال‌شده | فایل‌ها |
|---|---|---|
| L12 | `ffprobe_duration` بی‌استفاده حذف شد (به‌همراه import `subprocess` و ذکر ffprobe در README)؛ پارامتر `tmp_dir` از `prepare_single_inputs` حذف و فراخوانی به‌روزرسانی شد | `infrastructure/audio_io.py`, `application/job_runner.py`, `README.md` |
| M6 (تکمیلی) | `decode_audio_to_f32` مستقیم `array('f')` می‌سازد (بدون `b"".join` دوم و بدون `list(struct.unpack)`؛ ۳۰ دقیقه ۱۶k حدود ۱۱۵MB به‌جای صدها MB)؛ نوشتن upload در `asyncio.to_thread`؛ `model_status`/`import_file`/`import_zip` در endpointهای مدل و `download_model` در thread؛ `_download_one` هم از کش تأیید استفاده می‌کند | `infrastructure/audio_io.py`, `presentation/routers/uploads.py`, `presentation/routers/models.py`, `infrastructure/model_manager.py` |
| L5 | `time_to_words` اضافه شد (`12:30` → «دوازده و سی دقیقه»، `8:00` → «هشت»، `00:30` → «سی دقیقه»؛ نسبت‌هایی مثل `3:1` و `HH:MM:SS` دست‌نخورده) و `units_to_words` دیگر همه فاصله‌های دوگانه متن را جمع نمی‌کند — فقط کنار واحد فاصله می‌گذارد و پیش از نقطه‌گذاری پایانی فاصله اضافه نمی‌کند | `crates/fa-text/src/lib.rs` |
| M14 (تکمیلی) | `install-engines.sh` اضافه شد (build فقط بسته‌های خواسته‌شده و کپی `engine.json` + باینری در همان data dir host)؛ README به آن ارجاع می‌دهد؛ دستور `npm` در AGENTS.md به `cd apps/web && npm run lint && npm run build` اصلاح شد | `install-engines.sh`, `README.md`, `AGENTS.md` |
| مستندات | §۵.۱ پروتکل با پیاده‌سازی asyncio فعلی بازنویسی شد (تکه‌بندی ورودی، `asyncio.wait`، بیدارشدن روی `cancel_event`، انتقال خطای تسک ورودی، `to_thread` برای کار سنگین)؛ جدول §۷ (ظرفیت‌های engine-sdk، مهلت `send`، بلوک ضبط میکروفون) با کد هم‌راستا شد | `docs/protocol.md` |

**تست‌های جدید:** در `crates/fa-text` تست‌های `clock_times_become_words` و `units_do_not_touch_unrelated_spacing`.

**باقی‌مانده‌ها پس از دور دوم:** تولید `apps/web/package-lock.json` نیاز به `npm install` روی ماشین کاربر دارد؛ تأیید شنیداری TTS و تست میکروفون واقعی مرورگر نیازمند کاربر است؛ تست‌های واقعی هسته‌ها در CI نیستند چون مدل‌ها در git نیستند و دانلودشان طبق AGENTS.md نیاز به اجازه کاربر دارد؛ اجرای دستورهای تأیید (`cargo fmt/clippy/test`، `pytest`، `npm run lint && npm run build`) در این محیط (بدون شل) انجام نشده و باید روی Linux/WSL اجرا و خروجی واقعی ثبت شود.



---

## ۱۱. این دور: چرخهٔ عمر هسته، پارامترهای load، آفلود event loop و تم تیره

تاریخ: 2026-12-31. مبنا: `avakit-core` `aca7ece` و `avakit` `db42c6e` (به‌علاوهٔ commitهای مستندات همین دور).

| ID | شدت | اصلاح اعمال‌شده | فایل‌ها |
|---|---|---|---|
| C1 | P1 | پایان غیرعادی job با خطای پروتکلی host (`DomainError`) پروسهٔ هسته را می‌بندد، از `_processes` حذف می‌کند و job بعدی را روی پروسه/جریان تازه اجرا می‌کند؛ docstring چرخهٔ عمر به‌روز شد. تست با هستهٔ ساختگی که `result` با `chunk: 1` می‌فرستد ثابت می‌کند job دوم نتیجهٔ درست خودش را می‌گیرد (`test_protocol_error_discards_engine`). | `avakit-core/python/avakit/infrastructure/supervisor.py`, `python/tests/test_infrastructure/test_supervisor.py` |
| C2 | P1 | فیلد اختیاری `"load": true` در schema پارامترهای manifest پذیرفته و اعتبارسنجی می‌شود (boolean). `load_params_for` فقط همین پارامترها را در پیام `load` می‌فرستد و `Supervisor.load_and_run_job(load_params=...)` پارامترهای `load` و `start` را جدا نگه می‌دارد؛ مقایسهٔ `_load_unlocked` بدون تغییر ماند. manifestهای `tinyasr` (`threads`)، `tinytranslate` (`source_lang`/`target_lang`/`threads`)، `dpdfnet` (`mode`/`attenuation_limit_db`/`threads`)، `bina` (`single`/`threads`/`parallel`/`reader`)، `llama` (`context_size`/`threads`/`gpu_layers`) و `pokka` (`threads`/`q8_flow`) علامت‌گذاری شدند. مستند `add-engine.md` و `architecture.md` به‌روز شد. تست شمارش پیام `load` با هستهٔ ساختگی: تغییر زبان ⇒ یک `load`، تغییر `threads` ⇒ `load` دوم. | `avakit-core/python/avakit/domain/engine.py`, `application/job_runner.py`, `infrastructure/supervisor.py`, `engines/*/engine.json`, `docs/add-engine.md`, `docs/architecture.md`, `python/tests/test_application/test_engine_lifecycle.py`, `python/tests/test_domain/test_engine_params.py` |
| C3 | P2 | `resolve_model_dir` در job و `resolve_step_engine` در گراف با `await asyncio.to_thread(...)` اجرا می‌شوند تا `model_status` (هش فایل‌های مدل) event loop را قفل نکند؛ تست ثبت نام thread ثابت می‌کند `model_status` در job و گراف روی ترد اصلی اجرا نمی‌شود. | `avakit-core/python/avakit/application/job_runner.py`, `application/pipeline_runner.py`, `python/tests/test_application/test_engine_lifecycle.py` |
| C4 | P2 | نقشهٔ تیره تکمیل شد: `slate-900/950`، کل طیف `teal` (۵۰ تا ۹۵۰)، `rose-300`، `violet-50/700/900/950`، `blue-50/100/900/950`، `red-950`، `amber-950`، `sky-400` و قاعدهٔ `.dark .bg-white\/80`. اسکریپت نگهبان `scripts/check-dark-palette.mjs` همهٔ utilityهای رنگ `src/**/*.{ts,tsx,css}` را می‌خواند و shadeهای خارج از mapping و allowlist صریح (شِیدهای میانی ۵۰۰/۶۰۰ و solid accents) را با نام فایل/خط گزارش می‌کند؛ یک self-check هم در هر اجرا تشخیص shade نامپ‌شده و utility سفید نامپ‌شده را می‌آزماید. `check:theme` به `package.json` و job `web` در CI اضافه شد. | `avakit/apps/web/src/index.css`, `apps/web/scripts/check-dark-palette.mjs`, `apps/web/package.json`, `apps/web/eslint.config.js`, `.github/workflows/ci.yml` |
| C5 | P2 | `validateGraphForSave` پیش از `createPipeline`/`updatePipeline` سه قاعدهٔ endpoint سمت host (نود ورودی بدون سیم خروجی، نود خروجی بدون سیم ورودی، پورت عبوری بدون منبع) و نود ورودی/خروجی بدون پورت را با پیام فارسی شامل نام نود/پورت بررسی می‌کند. | `avakit/apps/web/src/lib/workflow.ts`, `apps/web/src/components/PipelineEditor.tsx` |
| C6 | P3 | `fail_unfinished` در هر دو `except` بیرونی `run_pipeline` stepهای `running` را `error` و `pending` را `skipped` می‌کند و `error_step`/`error_node_id` را ست می‌کند؛ تست با `RuntimeError` از `_execute_input_node` نشان می‌دهد اجرا `error` و همهٔ stepها پایانی می‌شوند. | `avakit-core/python/avakit/application/pipeline_runner.py`, `python/tests/test_presentation/test_pipeline_graph.py` |
| C7 | P3 | `PipelineStore.get` برای شناسهٔ نامعتبر/ناموجود `ErrorCode.NOT_FOUND` (HTTP 404، کد `not_found`) برمی‌گرداند؛ تست‌های `test_api_card17.py` به‌روز شدند. | `avakit-core/python/avakit/infrastructure/pipeline_store.py`, `python/tests/test_presentation/test_api_card17.py` |

**بررسی:** CI هر دو ریپو برای commitهای کد سبز است و pin اپ روی `aca7ece` قرار گرفت؛ خروجی واقعی jobها در `docs/progress.md` ثبت شده است. بررسی دستی مرورگر برای `/pipelines` در تم روشن/تیره و اجرای گراف با دو پورت هم‌زمان همچنان باز است (این محیط شل/مرورگر اجرایی ندارد).

**باقی‌مانده‌ها:** بررسی بصری نودهای ورودی/خروجی و پالت در تم تیره، آزمودن تعاملی حذف پورت/سیم و confirm حذف سیم ناسازگار، و یک اجرای واقعی گراف با ورودی متن+صوت روی سیستم کاربر.
