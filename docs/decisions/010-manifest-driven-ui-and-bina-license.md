# 010: UI/هستینگ عمومی بر اساس manifest و جداسازی هسته Bina (لایسنس CC BY-NC)

## وضعیت
پذیرفته‌شده (مرحله ۱)

## گزینه‌ها
1. **UI و host کاملاً داده‌محور از manifest و Router؛ هسته Bina جداگانه و خارج از installer** (انتخاب‌شده).
2. صفحات اختصاصی برای هر هسته در UI و کد host.
3. قرار دادن Bina کنار بقیه در installer با هشدار.

## مزایا و معایب
- گزینه ۱: قانون ۳ AGENTS.md («افزودن هسته جدید نباید نیاز به تغییر کد host یا UI داشته باشد») رعایت می‌شود؛ لایسنس غیرتجاری Bina (CC BY-NC 4.0) از توزیع GPL جدا می‌ماند (PLAN §2). عیب: UI باید انعطاف‌پذیر برای فرم params و نمایش خروجی باشد.
- گزینه ۲: خلاف قانون ۳، کد تکرار زیاد.
- گزینه ۳: PLAN §2 صریحاً می‌گوید Bina داخل installer قرار نگیرد و sidecar در ریپوی جدا با لایسنس خودش باشد.

## تصمیم
گزینه ۱:
- UI:
  - صفحه‌های بخش (`/stt`, `/denoise`, `/tts`, `/ocr`) فقط layout و نوع ورودی/خروجی را تعیین می‌کنند؛ فهرست هسته‌ها از `list_engines` می‌آید و فرم تنظیمات از `manifest.params` ساخته می‌شود (`ParamForm`).
  - فهرست مقصدهای «ارسال به…» از `Router` (بر اساس `accepts`) ساخته می‌شود.
  - هیچ نام هسته‌ای در کد UI یا host نیست؛ نام‌ها فقط در `engine.json` و داده کاربر.
- هسته Bina:
  - لایسنس CC BY-NC 4.0؛ در ریپوی جدا (`avakit-engine-bina`)؛ به صورت model pack اختیاری (zip) نصب می‌شود؛ در UI هشدار غیرتجاری ثابت نمایش داده می‌شود؛ در installer نهایی نیست.
  - این هشدار و مدیریت لایسنس بر اساس `manifest.models[].license` و `commercial_use` عمومی است، نه hardcode برای Bina.
  - مدل‌های Bina از `https://huggingface.co/Reza2kn/Bina-0.4-Microscopy-Rust/resolve/126d4cc09035b60b204cdb08fa1e68588fa36b8e/models/...` وابسته به manifest.
  - pdfium: نسخه `chromium/8230` بدون V8 (`pdfium-win-x64.tgz`، sha256 `87e9e231c61305fb571cd18e2fa19f9d95a2f3604bd2214a82153da9bfaebdfa`)؛ پوشه `licenses/` این بسته در notices برنامه و `LICENSE_NOTICES.md` ذکر می‌شود.

## دلیل
رعایت قانون ۳ و ۴ AGENTS.md و PLAN §2، و جلوگیری از نشت لایسنس غیرتجاری به installer اصلی.
