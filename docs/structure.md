# ساختار پوشه‌ها و مسئولیت ماژول‌ها

هدف این سند، درخت پوشه‌های ریپوی `avakit` و مسئولیت هر بخش است. هسته و API سرور در ریپوی جدا
[`avakit-core`](https://github.com/mojtabajafarzadeh/avakit-core) نگهداری می‌شود و در این ریپو به‌صورت
submodule در `core/` قرار دارد (ساختار کامل core در `core/README.md` و `core/docs/integration.md` آمده است).

```
avakit/
├── AGENTS.md
├── PLAN.md
├── README.md
├── LICENSE
├── LICENSE_NOTICES.md                 # noticeهای اجزای اپ (UI/فونت)؛ core جداست
├── .gitmodules                        # core → avakit-core (روی commit pin‌شده)
├── run.sh                             # venv + pip install -e core/python -e apps/server + uvicorn avakit_app
├── install-engines.sh                 # پوستهٔ نازک روی core/install-engines.sh
├── pytest.ini                         # تست‌های اپ (apps/server/tests)
├── .github/workflows/ci.yml           # submodules: recursive؛ تست‌های core + اپ + build UI
├── core/                              # submodule: avakit-core
│   ├── crates/{engine-protocol,engine-sdk,fa-text}
│   ├── engines/{echo,tinyasr,pokka,dpdfnet,bina}
│   ├── tools/{engine-conformance,prepare-dpdfnet}
│   ├── python/
│   │   ├── pyproject.toml             # name = "avakit-core", module = "avakit"
│   │   ├── requirements.txt
│   │   ├── avakit/                    # Host API: domain / application / infrastructure / presentation
│   │   └── tests/                     # تست‌های core
│   ├── docs/{protocol,add-engine,architecture,integration}.md + decisions/001..010
│   └── install-engines.sh
├── apps/
│   ├── web/                           # React + TypeScript + Tailwind (UI در مرورگر)
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   └── src/
│   │       ├── main.tsx
│   │       ├── App.tsx
│   │       ├── api/                   # wrapper تایپ‌شده روی REST و WebSocket
│   │       ├── audio/                 # mic.ts (getUserMedia + PCM) و wavPlayer.ts
│   │       ├── components/            # کامپوننت‌های عمومی (EngineSelect، ParamForm، SendToMenu، …)
│   │       ├── pages/                 # Stt/Denoise/Tts/Ocr/Pipelines/Library/Models/Settings/Notices
│   │       ├── hooks/                 # useEngines، useJobStream، useMicSession، useTheme، …
│   │       ├── lib/                   # format، params، download
│   │       ├── types/                 # DTOهای هم‌نام با API
│   │       └── assets/fonts/Vazirmatn*
│   └── server/                        # پوستهٔ نازک اپ
│       ├── pyproject.toml             # name = "avakit-app", dependency = avakit-core
│       ├── requirements.txt           # -e ../../core/python + pytest
│       ├── avakit_app/
│       │   ├── main.py                # create_app(): create_core_app(extra_routers=[notices], static_dir=apps/web/dist)
│       │   └── notices.py             # /api/notices و /api/notices/file (ترکیب noticeهای اپ و core/LICENSE_NOTICES.md)
│       └── tests/
│           └── test_app.py            # تست‌های notices و سرو static/SPA
├── docs/
│   ├── architecture.md                # معماری کامل (core + اپ) با مسیرهای جدید
│   ├── structure.md
│   ├── deps.lock.md                   # وابستگی‌های اپ؛ نسخه‌های core در core/docs/deps.lock.md
│   ├── progress.md
│   ├── protocol.md                     # کپی سند پروتکل (نسخهٔ اصلی در core/docs/protocol.md)
│   ├── add-engine.md                   # کپی سند افزودن هسته (نسخهٔ اصلی در core/docs/add-engine.md)
│   ├── review.md / audit.md / spikes.md
│   └── decisions/                     # 001..011
└── spikes/                            # تحقیق‌های اولیه (Cargo workspace جدا)
```

## مسئولیت ماژول‌ها

### پوستهٔ اپ (`apps/server/avakit_app`)
- `main.py`: `create_app()` هستهٔ `avakit.main.create_app` را با `extra_routers=[notices.router]` و
  `static_dir` (از `AVAKIT_WEB_DIR` یا `apps/web/dist`) صدا می‌زند؛ middleware امنیتی، error handlerها، همهٔ
  مسیرهای `/api/*` (engines/jobs/artifacts/models/uploads/settings/pipelines)، `/ws` و `/ws/mic` از core می‌آیند.
- `notices.py`: `/api/notices` و `/api/notices/file`؛ جدول `LICENSE_NOTICES.md` این ریپو و
  `core/LICENSE_NOTICES.md` را با هم ترکیب می‌کند و لایسنس‌های `pypdfium2` را از بستهٔ نصب‌شده می‌خواند.

### UI (`apps/web`)
- فقط React + TypeScript + Tailwind؛ بدون منطق inference.
- `audio/mic.ts` ضبط با `getUserMedia` روی `localhost` (Secure Context) و ارسال PCM f32 با WebSocket.
- `components/ParamForm.tsx` فرم را از `manifest.params` می‌سازد (پارامترهای `advanced` در بخش بازشونده «تنظیمات بیشتر»)؛ `components/SendToMenu.tsx` از `Router` می‌گیرد.
- تم روشن/تاریک: `hooks/useTheme.ts` (ذخیره در `localStorage`، پیش‌فرض از `prefers-color-scheme`، دنبال‌کردن تغییر تم سیستم تا انتخاب دستی)، اسکریپت اعمال پیش از رندر در `index.html`، متغیرها و بازنویسی پالت در `index.css` و دکمهٔ تغییر تم در هدر `components/Layout.tsx`؛ تغییر تم با کلاس موقت `theme-transition` و ترنزیشن نرم رنگ‌ها انجام می‌شود.

### هسته (`core/` — ریپوی avakit-core)
- `core/crates/engine-protocol`: typeها و framing مشترک host/هسته‌ها (Engine Protocol v1).
- `core/crates/engine-sdk`: حلقهٔ اصلی sidecarها (reader/writer/inference، cancel، خطا، CPU check).
- `core/crates/fa-text`: نرمال‌ساز فارسی برای TTS (اعداد، تاریخ جلالی، واحدها، نیم‌فاصله).
- `core/engines/{echo,tinyasr,pokka,dpdfnet,bina}`: هر هسته یک پروسهٔ جدا با `engine.json`.
- `core/python/avakit`: پکیج host/API شامل `domain`، `application`، `infrastructure` (Registry، Supervisor،
  ModelManager، ArtifactStore، Database، AudioIO، …) و `presentation` (راوترها، WebSocketها، امنیت، خطاها).
- `core/tools/engine-conformance` و `core/tools/prepare-dpdfnet`: ابزار تست پروتکل و آماده‌سازی مدل DPDFNet.

### Docs
- `docs/architecture.md`: معماری کامل پروژه (host + هسته‌ها + UI) با مسیرهای جدید.
- `docs/structure.md`: همین سند.
- `docs/progress.md`: خروجی واقعی دستورهای تأیید و گزارش تغییرات.
- `docs/deps.lock.md`: وابستگی‌های اپ؛ وابستگی‌های core در `core/docs/deps.lock.md`.
- `docs/decisions/NNN-*.md`: تصمیم‌های معماری.
