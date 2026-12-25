# 008: تبدیل نرخ نمونه با rubato در host

## وضعیت
پذیرفته‌شده (تصمیم کاربر در تأیید مرحله ۰)

## گزینه‌ها
1. **استفاده از crate `rubato` در host برای همه تبدیل‌های نرخ نمونه** (انتخاب‌شده).
2. کپی کردن `AudioResampler` دستی VoxaLocal (تفسیر خطی + فیلتر ۵-tap Hamming هنگام downsampling).
3. واگذاری تبدیل به هر هسته (tinyasr/pokka/dpdfnet خودشان نرخ را تبدیل کنند).

## مزایا و معایب
- گزینه ۱: کیفیت و تست‌شدگی بهتر، پشتیبانی چند نرخ دلخواه، مطابق PLAN §3.3 («host تبدیل sample rate را با `rubato` انجام می‌دهد»)، مستقل از پیاده‌سازی دستی VoxaLocal. عیوب: یک dependency اضافه (در PLAN موجود است) و باید chunk/flush را درست استفاده کرد.
- گزینه ۲: کد موجود VoxaLocal ولی ساده و‌تقریبی (linear interpolation)؛ در VoxaLocal rubato تعریف شده ولی جایی استفاده نشده است (grep در `src-tauri/src` فقط `Cargo.toml` را یافت).
- گزینه ۳: هر هسته باید logic تبدیل داشته باشد؛ تقسیم مسئولیت‌ها را خراب می‌کند و طبق PLAN host این کار را انجام می‌دهد.

## تصمیم
گزینه ۱: `rubato` در لایه `AudioIO` host (`apps/desktop/src-tauri/src/infrastructure/audio_io.rs`).
- مسیرهای تبدیل:
  - ورودی میکروفون/فایل به نرخ مورد انتظار هسته (برای STT: ۱۶۰۰۰ Hz؛ برای Denoise: `output_rate`/`sample_rate` از مدل ۱۶۰۰۰؛ TTS: ورودی متن، خروجی ۲۴۰۰۰).
  - خروجی TTS (۲۴۰۰۰ Hz) برای ارسال به STT (۱۶۰۰۰ Hz) یا Denoise (۱۶۰۰۰ Hz) در host با rubato تبدیل می‌شود؛ هیچ بخشی به resampler دستی وابسته نیست.
  - voice cloning: f32 مونو ۲۴۰۰۰ Hz برای `MimiEncoder`.
- فایل‌های ورودی کاربر (WAV/MP3/OGG/FLAC/M4A) در host decode می‌شوند (symphonia 0.5 با feature `all`، `opus` 0.4 برای Ogg/Opus، fallback `ffmpeg` در صورت وجود) و سپس با rubato به نرخ هدف می‌روند.
- در `AudioIO` تست واحد برای هر نرخ رایج (8000، 16000، 22050، 24000، 44100، 48000) و بررسی طول خروجی و کیفیت‌سنجی پایه انجام می‌شود.
