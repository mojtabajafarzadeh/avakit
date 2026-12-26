# AGENTS.md

پروژه: وب‌اپ محلی آفلاین روی Linux/WSL با چهار بخش STT، TTS، حذف نویز و OCR که خروجی هر بخش به بخش‌های دیگر فرستاده می‌شود. Host پایتون (FastAPI + WebSocket + SQLite)، هسته‌های پردازشی Rust sidecar و UI React در مرورگر است. نقشه کامل در `PLAN.md` است.

## روش کار
- کارت‌های `PLAN.md` را به ترتیب اجرا کن. تا «تعریف انجام‌شدن» یک کارت کامل نشده، سراغ کارت بعد نرو.
- پایان هر کارت: دستورهای تأیید را اجرا کن، خروجی واقعی را در `docs/progress.md` بنویس، یک commit با پیام `card-NN: ...` بزن.
- API هیچ کتابخانه‌ای را حدس نزن. اول سورس همان نسخه pin‌شده را بخوان.
- اگر spike شکست خورد یا فرضی غلط بود، متوقف شو، گزارش بده و منتظر تصمیم بمان. جایگزین را سرخود انتخاب نکن.
- کاری که اجرا یا تست نکرده‌ای را «انجام‌شده» ننویس.
- قبل از هر دانلود (مدل، crate، وابستگی، داده) اجازه بگیر و آن را دقیق گزارش کن.

## قواعد معماری (تغییر ندهی)
1. هر هسته یک پروسه جدا (sidecar) است. host هیچ کتابخانه inference را link یا import نمی‌کند.
2. ارتباط host و هسته فقط با Engine Protocol v1 روی stdin/stdout. لاگ فقط روی stderr.
3. افزودن هسته جدید نباید نیاز به تغییر کد host یا UI داشته باشد.
4. بخش‌ها همدیگر را import نمی‌کنند؛ تبادل فقط با Artifact است.
5. بعد از نصب مدل‌ها برنامه بدون اینترنت کار می‌کند. تنها ترافیک مجاز: دانلود مدل با کلیک کاربر.
6. هیچ مدلی داخل git نمی‌رود.
7. UI هیچ منطق مخصوص هسته‌ای ندارد؛ فهرست هسته‌ها، فرم پارامترها و مقصدهای «ارسال به…» از manifest (`engine.json`) و Router ساخته می‌شوند.

## محیط
- build و تست روی Linux/WSL (Ubuntu 24.04، x86_64)، نه ویندوز/MSVC.
- Rust stable (حداقل 1.92؛ `ort = "=2.0.0-rc.15"` در `rust-version` خود 1.92 می‌خواهد).
- Python 3.12، FastAPI + Uvicorn + WebSocket + SQLite (host).
- Node 22+ (نصب‌شده 24.19.0)، React + TypeScript + Tailwind (UI در مرورگر، بدون Tauri).
- `ffmpeg` برای decode و resample صوت؛ `pypdfium2` برای رندر PDF.
- نسخه‌ها و commit همه وابستگی‌های خارجی در `docs/deps.lock.md` ثبت می‌شود.

## دستورهای تأیید
```
cargo fmt --check
cargo clippy --workspace -- -D warnings
cargo test --workspace
python3 -m pytest
cd apps/web && npm run lint && npm run build
```
