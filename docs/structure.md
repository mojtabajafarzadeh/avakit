# ساختار پوشه‌ها و مسئولیت ماژول‌ها

هدف این سند، درخت پوشه‌های ریپوی `avakit` و مسئولیت هر بخش است. هسته و API سرور در ریپوی جدا
[`avakit-core`](https://github.com/mojtabajafarzadeh/avakit-core) نگهداری می‌شود و در پروژه به‌صورت چک‌اوت
جدا (هم‌سطح `../avakit-core` یا پوشهٔ `core/`) قرار دارد؛ `run.sh`، `install-engines.sh` و CI هر دو مسیر را
پشتیبانی می‌کنند و CI کامیت pin‌شده را در `core/` checkout می‌کند (ساختار کامل core در `avakit-core/README.md`
و `avakit-core/docs/integration.md` آمده است).

```
avakit/
├── AGENTS.md
├── PLAN.md
├── README.md
├── LICENSE
├── LICENSE_NOTICES.md                 # noticeهای اجزای اپ (UI/فونت)؛ core جداست
├── run.sh                             # پیدا کردن avakit-core + venv + pip install -e core/python -e apps/server + uvicorn avakit_app
├── install-engines.sh                 # پوستهٔ نازک روی <avakit-core>/install-engines.sh
├── pytest.ini                         # تست‌های اپ (apps/server/tests)
├── .github/workflows/ci.yml           # checkout avakit-core در core/ + تست‌های core + اپ + build UI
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
│   │       ├── pages/                 # Stt/Denoise/Tts/Ocr/Summarize/Translate/Pipelines/Library/Models/Settings/Notices
│   │       ├── hooks/                 # useEngines، useEngineParams (defaultهای ذخیره‌شده)، useEngineSelection (ذخیره انتخاب هسته/مدل)، useJobStream، useMicSession، …
│   │       ├── lib/                   # format، params، download
│   │       ├── types/                 # DTOهای هم‌نام با API
│   │       └── assets/fonts/Vazirmatn*
│   └── server/                        # پوستهٔ نازک اپ
│       ├── pyproject.toml             # name = "avakit-app", dependency = avakit-core
│       ├── requirements.txt           # pytest (نصب avakit-core با run.sh/CI انجام می‌شود)
│       ├── avakit_app/
│       │   ├── main.py                # create_app(): create_core_app(extra_routers=[notices], static_dir=apps/web/dist)
│       │   └── notices.py             # /api/notices و /api/notices/file (ترکیب noticeهای اپ و <core>/LICENSE_NOTICES.md)
│       └── tests/
│           └── test_app.py            # تست‌های notices و سرو static/SPA
├── docs/
│   ├── architecture.md                # معماری کامل (core + اپ) با مسیرهای جدید
│   ├── structure.md
│   ├── deps.lock.md                   # وابستگی‌های اپ؛ نسخه‌های core در avakit-core/docs/deps.lock.md
│   ├── progress.md
│   ├── protocol.md                     # کپی سند پروتکل (نسخهٔ اصلی در avakit-core/docs/protocol.md)
│   ├── add-engine.md                   # کپی سند افزودن هسته (نسخهٔ اصلی در avakit-core/docs/add-engine.md)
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
  `<core>/LICENSE_NOTICES.md` را با هم ترکیب می‌کند و لایسنس‌های `pypdfium2` را از بستهٔ نصب‌شده می‌خواند.

### UI (`apps/web`)
- فقط React + TypeScript + Tailwind؛ بدون منطق inference.
- `audio/mic.ts` ضبط با `getUserMedia` روی `localhost` (Secure Context) و ارسال PCM f32 با WebSocket.
- `components/ParamForm.tsx` فرم را از `manifest.params` می‌سازد (پارامترهای `advanced` در بخش بازشونده «تنظیمات بیشتر»، رشته‌های `multiline` به‌صورت textarea تمام‌عرض و `secret` به‌صورت ورودی رمز)؛ `components/ParamDefaultsActions.tsx` دکمه‌های بازگرداندن و «ذخیره به‌عنوان پیش‌فرض» را نشان می‌دهد؛ `components/SendToMenu.tsx` از `Router` می‌گیرد؛ `components/PipelineEditor.tsx` ویرایشگر گراف ورک‌فلو است و از `components/workflow/WorkflowCanvas.tsx` (بوم `@xyflow/react` با pan/zoom، مینی‌مپ، grid و پالت جست‌وجوپذیر `EnginePalette.tsx` شامل هسته‌ها، نود خودکار و نودهای ورودی/خروجی)، `EngineNode.tsx` (نود هسته، کارت آبی ورودی با سوکت‌های ارسال، کارت سبز خروجی با سوکت دریافت/ارسال و نمایش نتیجهٔ هر پورت)، `NodeInspector.tsx` (تنظیمات کامل هسته/مدل/پارامترها یا نام و پورت‌های نوع‌دار نود ورودی/خروجی با ذخیره فقط تفاوت‌ها با پیش‌فرض‌ها)، `OutputResultView.tsx` (پیش‌نمایش متن/تصویر/صدا/PDF و دریافت فایل) و `WorkflowRunPanel.tsx` (ورودی مستقل هر پورت متصل نود ورودی و پورت اجباری بدون سیم، اجرا/لغو، وضعیت و گزارش `run.outputs`) استفاده می‌کند؛ helper مشترک پورت‌ها، سازگاری نوع، تشخیص چرخه و اعتبارسنجی اتصال در `lib/workflow.ts` است.
- صفحه‌های مدل‌ها (`ModelsPage.tsx`): افزودن مدل از فایل مدل محلی (GGUF)، لینک هاگینگ‌فیس، ZIP یا API (`POST /api/models/install-api` برای هسته‌هایی که در manifest بلوک `api_model` دارند، مثل `llm-api`)؛ برای مدل محلی، فایل با `POST /api/models/install-file` (مسیر روی سرور) یا `install-file-upload` (مرورگر) به‌عنوان مدل سفارشی ثبت می‌شود. انتخاب هسته/مدل هر بخش در `localStorage` نگه داشته می‌شود و پارامترهای مخصوص مدل API (مثل base_url/model_name/api_key) در فرم صفحه بخش با انتخاب آن مدل پنهان می‌شوند.
- تم روشن/تاریک: `hooks/useTheme.ts` (ذخیره در `localStorage`، پیش‌فرض از `prefers-color-scheme`، دنبال‌کردن تغییر تم سیستم تا انتخاب دستی)، اسکریپت اعمال پیش از رندر در `index.html`، متغیرها و بازنویسی پالت در `index.css` و دکمهٔ تغییر تم در هدر `components/Layout.tsx`؛ تغییر تم با کلاس موقت `theme-transition` و ترنزیشن نرم رنگ‌ها انجام می‌شود.

### هسته (`../avakit-core` — ریپوی avakit-core)
- `crates/engine-protocol`: typeها و framing مشترک host/هسته‌ها (Engine Protocol v1).
- `crates/engine-sdk`: حلقهٔ اصلی sidecarها (reader/writer/inference، cancel، خطا، CPU check).
- `crates/fa-text`: نرمال‌ساز فارسی برای TTS (اعداد، تاریخ جلالی، واحدها، نیم‌فاصله).
- `crates/summarize-common`: تکه‌کردن متن و map-reduce مشترک هسته‌های خلاصه‌سازی (`llm-api` و `llama`).
- `engines/{echo,tinyasr,pokka,dpdfnet,bina,llm-api,llama,tinytranslate}`: هر هسته یک پروسهٔ جدا با `engine.json`.
- `python/avakit`: پکیج host/API شامل `domain`، `application`، `infrastructure` (Registry، Supervisor،
  ModelManager، ArtifactStore، Database، AudioIO، …) و `presentation` (راوترها، WebSocketها، امنیت، خطاها).
- `tools/engine-conformance` و `tools/prepare-dpdfnet`: ابزار تست پروتکل و آماده‌سازی مدل DPDFNet.

### Docs
- `docs/architecture.md`: معماری کامل پروژه (host + هسته‌ها + UI) با مسیرهای جدید.
- `docs/structure.md`: همین سند.
- `docs/progress.md`: خروجی واقعی دستورهای تأیید و گزارش تغییرات.
- `docs/deps.lock.md`: وابستگی‌های اپ؛ وابستگی‌های core در `avakit-core/docs/deps.lock.md`.
- `docs/decisions/NNN-*.md`: تصمیم‌های معماری.
