# 011: نسخه ۱ وب‌اپ محلی روی Linux/WSL با host پایتون و هسته‌های Rust

## وضعیت
تصمیم نهایی کاربر

## گزینه‌ها
1. **وب‌اپ محلی: Host پایتون (FastAPI + WebSocket + SQLite)، UI React در مرورگر، هسته‌های Rust sidecar، هدف Linux/WSL** (انتخاب‌شده).
2. اپ دسکتاپ ویندوز با Tauri 2 و host Rust (طرح اولیه، لغو شد).
3. وب‌اپ با host Rust (axum) یا Node.
4. پورت کردن هسته‌ها به پایتون (لغو شد).

## مزایا و معایب
- گزینه ۱: توسعه و اجرا در WSL ساده است؛ UI در مرورگر (از جمله مرورگر ویندوز روی `localhost`) بدون بسته‌بندی و installer؛ host پایتون برای FastAPI/WebSocket/SQLite سریع‌تر توسعه می‌یابد؛ هسته‌های Rust (tinyasr، pokka-core، sherpa-onnx/DPDFNet، Bina Rust) به عنوان پروسه جدا باقی می‌مانند و قانون «host هیچ کتابخانه inference را link نمی‌کند» حفظ می‌شود. عیب: وابستگی به `ffmpeg` و `pypdfium2` روی سیستم، و hotkey/overlay دسکتاپ حذف می‌شوند.
- گزینه ۲: نیازمند ویندوز/MSVC برای build و تست، installer، WebView2؛ در محیط توسعه فعلی (Linux WSL2) قابل build نیست.
- گزینه ۳: کار اضافه بدون مزیت مشخص؛ زبان host با PLAN هم‌خوان نیست.
- گزینه ۴: ناقض PLAN و کیفیت/سرعت هسته‌ها.

## تصمیم
گزینه ۱:
- UI: React + TypeScript + Tailwind در `apps/web/`، در مرورگر روی `http://localhost:<port>` باز می‌شود.
- Host: Python 3.12 + FastAPI + Uvicorn + WebSocket + SQLite در `apps/server/avakit/` با چهار لایه presentation/application/domain/infrastructure و portها در `application/ports.py`.
- هسته‌ها: Rust sidecar طبق Engine Protocol v1 و `engine.json`: `tinyasr` (vendor VoxaLocal `8d642644`)، `pokka` (`pokka-core` 1.0.5 از `bgub/pokka` `13eb32da...`)، `dpdfnet` (`sherpa-onnx` 2.0.4)، `bina` (ریپوی جدا `avakit-engine-bina` بر اساس `Reza2kn/Bina-0.4-Microscopy-Rust` sha `126d4cc0...`).
- ضبط میکروفون و صدای سیستم/تب ویدیوکال فقط در مرورگر (`getUserMedia` و `getDisplayMedia` با اشتراک صدا روی `localhost`) و ارسال PCM مونو با WebSocket؛ در حالت ترکیبی دو جریان در مرورگر با `GainNode` مخلوط می‌شوند؛ هیچ cpal/sounddevice/libasound2-dev در host نیست و ضبط صدای native همچنان در مرورگر/سیستم‌عامل محدود است.
- decode و resample صوت در host پایتون با `ffmpeg` (سند 008).
- رندر PDF در host پایتون با `pypdfium2` 5.16.0 (همراه با لایسنس‌های PDFium در notices).
- از نسخه ۱ حذف شد: hotkey سراسری، پنجره شناور، installer NSIS/WebView2، `.exe`.
- build scriptها دانلود خودکار نکنند: `SHERPA_ONNX_ARCHIVE_DIR`/`SHERPA_ONNX_LIB_DIR` و `ORT_LIB_PATH`؛ فایل‌ها خارج از ریپو.
- داده کاربر: `~/.local/share/avakit/` (یا `$XDG_DATA_HOME/avakit/`).
