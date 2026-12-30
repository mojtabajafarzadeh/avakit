# AGENTS.md

پروژه: وب‌اپ محلی آفلاین روی Linux/WSL با شش بخش STT، TTS، حذف نویز، OCR، خلاصه‌سازی (summarize) و ترجمه (translate) که خروجی هر بخش به بخش‌های دیگر فرستاده می‌شود. هسته و API در ریپوی جدا [`avakit-core`](https://github.com/mojtabajafarzadeh/avakit-core) است و در پروژه به‌صورت چک‌اوت جدا (هم‌سطح `../avakit-core` یا پوشهٔ `core/`) مصرف می‌شود؛ این ریپو فقط UI React در مرورگر (`apps/web/`) و پوستهٔ نازک اپ (`apps/server/avakit_app/`) را نگه می‌دارد. نقشه کامل در `PLAN.md` است.

## ساختار دو ریپو
- **`avakit-core` (ریپوی جدا، در پروژه `../avakit-core/`):** Engine Protocol v1، crateهای `engine-protocol`/`engine-sdk`/`fa-text`، همهٔ هسته‌ها (`engines/*`)، ابزارهای conformance، و پکیج پایتون host/API با نام `avakit` (`python/avakit`). هر تغییری در هسته‌ها، پروتکل، یا API سرور در `avakit-core` انجام و در همان ریپو کامیت/پوش می‌شود. `run.sh` و `install-engines.sh` این ریپو، `avakit-core` را در `./core` یا `../avakit-core` پیدا می‌کنند و CI اپ آن را در `core/` روی کامیت pin‌شده (`8d662c2`) checkout می‌کند.
- **این ریپو (`avakit`):** UI در `apps/web/`، پوستهٔ اپ `apps/server/avakit_app/` (سرو UI build شده + مسیر `/api/notices`)، تست‌های اپ (`apps/server/tests/`)، اسکریپت‌های `run.sh`/`install-engines.sh`، مستندات اپ.
- قواعد معماری و Engine Protocol v1 و مسیرهای `/api/*` و `/ws*` بین دو ریپو ثابت‌اند؛ UI هیچ منطق مخصوص هسته‌ای ندارد و مسیرهای core را از manifest و Router می‌سازد.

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
5. بعد از نصب مدل‌ها برنامه بدون اینترنت کار می‌کند. تنها ترافیک مجاز: دانلود مدل با کلیک کاربر و درخواست هسته `llm-api` به سرور OpenAI-compatible تنظیم‌شدهٔ کاربر (فقط هنگام اجرای job؛ `llama` کاملاً محلی است).
6. هیچ مدلی داخل git نمی‌رود.
7. UI هیچ منطق مخصوص هسته‌ای ندارد؛ فهرست هسته‌ها، فرم پارامترها و مقصدهای «ارسال به…» از manifest (`engine.json`) و Router ساخته می‌شوند.

## محیط
- build و تست روی Linux/WSL (Ubuntu 24.04، x86_64)، نه ویندوز/MSVC.
- Rust stable (حداقل 1.92؛ `ort = "=2.0.0-rc.15"` در `rust-version` خود 1.92 می‌خواهد) — workspace در `avakit-core` است.
- Python 3.12، FastAPI + Uvicorn + WebSocket + SQLite (host در `avakit-core/python/avakit`؛ اپ در `apps/server/avakit_app`).
- Node 22+ (نصب‌شده 24.19.0)، React + TypeScript + Tailwind (UI در مرورگر، بدون Tauri).
- `ffmpeg` برای decode و resample صوت؛ `pypdfium2` برای رندر PDF.
- نسخه‌ها و commit همه وابستگی‌های خارجی در `docs/deps.lock.md` (اپ) و `<avakit-core>/docs/deps.lock.md` (هسته) ثبت می‌شود.
- برای نصب وابستگی‌های پایتون: `pip install -e <avakit-core>/python -e apps/server`.

## دستورهای تأیید
```
CORE=../avakit-core   # or core/ if avakit-core is cloned inside this repo
(cd "$CORE" && cargo fmt --check)
(cd "$CORE" && cargo clippy --workspace -- -D warnings)
(cd "$CORE" && cargo test --workspace)
(cd "$CORE/python" && python3 -m pytest)
python3 -m pytest
cd apps/web && npm run lint && npm run build
```
