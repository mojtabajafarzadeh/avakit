// /ocr — OCR of an image or PDF: line boxes over the image, click box to highlight the
// line, editable RTL text, PDF page progress/cancel, send-to (PLAN card 15).
import { useRef, useState } from 'react';
import { artifactMediaUrl } from '../api/artifacts';
import { uploadMediaUrl } from '../api/uploads';
import Layout from '../components/Layout';
import LibraryPicker from '../components/LibraryPicker';
import EngineSelect from '../components/EngineSelect';
import ParamForm from '../components/ParamForm';
import ParamDefaultsActions from '../components/ParamDefaultsActions';
import JobStatusBar from '../components/JobStatusBar';
import SendToMenu from '../components/SendToMenu';
import NoEngineNotice from '../components/NoEngineNotice';
import ModelWarning from '../components/ModelWarning';
import { useEngines } from '../hooks/useEngines';
import { useModels } from '../hooks/useModels';
import { useUpload } from '../hooks/useUpload';
import { useEngineParams } from '../hooks/useEngineParams';
import { useEngineSelection, modelInstalledChecker } from '../hooks/useEngineSelection';
import { useJobStream } from '../hooks/useJobStream';
import { useTerminalJobSync } from '../hooks/useTerminalJobSync';
import { IMAGE_OR_PDF_FILE_ACCEPT, cleanParams, engineFormParams, isPdfExt, modelFileNames } from '../lib/params';
import { copyText } from '../lib/download';
import { formatBytes } from '../lib/format';
import type { ArtifactSummary, Job, OcrLine } from '../types/api';

function isTerminal(job: Job | null): boolean {
  return !!job && (job.status === 'done' || job.status === 'error' || job.status === 'cancelled');
}

function extractLines(job: Job): OcrLine[] {
  const res = job.result;
  if (!res || !Array.isArray(res.lines)) return [];
  const out: OcrLine[] = [];
  for (const raw of res.lines as unknown[]) {
    if (raw && typeof raw === 'object') {
      const r = raw as Record<string, unknown>;
      if (Array.isArray(r.box) && r.box.length === 4) {
        out.push({
          box: r.box as [number, number, number, number],
          text: String(r.text ?? ''),
          confidence: typeof r.confidence === 'number' ? r.confidence : undefined,
          page: typeof r.page === 'number' ? r.page : undefined,
        });
      }
    }
  }
  return out;
}

export default function OcrPage() {
  const { engines, errors } = useEngines();
  const { models } = useModels();
  const sel = useEngineSelection(engines, 'ocr');
  const paramCtl = useEngineParams(sel.engine);
  const params = paramCtl.values;
  const installed = modelInstalledChecker(models);

  const upload = useUpload();
  const [libArtifact, setLibArtifact] = useState<ArtifactSummary | null>(null);
  const stream = useJobStream();
  const [edited, setEdited] = useState<{ jobId: string; text: string } | null>(null);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  useTerminalJobSync(stream);

  const job = stream.job;
  const terminal = isTerminal(job);
  const lines = terminal && job ? extractLines(job) : [];
  const artifactId = terminal && job?.status === 'done' ? job.artifact_id : null;

  const rawText = job?.text ?? '';
  const text = terminal && job ? (edited && edited.jobId === job.id ? edited.text : rawText) : '';
  const progressPages =
    terminal && job
      ? Array.from(new Set(lines.map((l) => l.page).filter((p): p is number => typeof p === 'number')))
      : [];

  const inputName = upload.upload?.name ?? libArtifact?.path ?? '';
  const isPdfInput = isPdfExt(inputName);
  const isImageInput = !isPdfInput && (!!upload.upload || !!libArtifact?.id);
  const previewUrl = upload.upload
    ? uploadMediaUrl(upload.upload.id)
    : libArtifact && !isPdfInput
      ? artifactMediaUrl(libArtifact.id)
      : null;

  const canStart =
    !!sel.engine &&
    !stream.starting &&
    !upload.uploading &&
    (upload.upload !== null || libArtifact !== null);

  async function startOcr() {
    if (!sel.engine) return;
    setEdited(null);
    setSelectedLine(null);
    setImgSize(null);
    const inputs = upload.upload
      ? [{ type: 'file' as const, upload_id: upload.upload.id }]
      : libArtifact
        ? [{ type: 'file' as const, artifact_id: libArtifact.id }]
        : [];
    if (inputs.length === 0) return;
    await stream.start({
      engine_id: sel.engine.id,
      model_id: sel.engine.models.length > 0 ? sel.modelId : null,
      params: cleanParams(params),
      inputs,
    });
  }

  function resetAll() {
    stream.reset();
    setEdited(null);
    setSelectedLine(null);
    setImgSize(null);
  }

  function selectLine(idx: number) {
    setSelectedLine(idx);
    const ta = textRef.current;
    if (!ta) return;
    // Highlight the line's text inside the textarea when it's still verbatim.
    const lineText = lines[idx]?.text;
    if (lineText) {
      const pos = text.indexOf(lineText);
      if (pos >= 0) {
        ta.focus();
        ta.setSelectionRange(pos, pos + lineText.length);
      }
    }
  }

  const showImage = !!previewUrl && isImageInput;

  return (
    <Layout
      title="تصویر به متن (OCR)"
      subtitle="متن فارسی را از تصویر یا PDF چندصفحه‌ای استخراج کنید."
      currentPath="/ocr"
    >
      {Object.keys(errors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <strong>هشدار:</strong> تشخیص متن در جدول‌ها و همچنین نمادهای{' '}
        <span className="font-mono" dir="ltr">
          + &lt; &gt;
        </span>{' '}
        ممکن است کامل یا دقیق نباشد؛ متن خروجی را پیش از استفاده بررسی کنید.
      </div>

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۱. انتخاب هسته و تنظیمات</h2>
        {sel.engines.length === 0 ? (
          <NoEngineNotice kindLabel="تصویر به متن" />
        ) : (
          <>
            <EngineSelect
              engines={sel.engines}
              engineId={sel.engineId}
              modelId={sel.modelId}
              onEngineChange={sel.setEngineId}
              onModelChange={sel.setModelId}
              disabled={stream.starting}
              modelInstalled={installed}
            />
            <div className="mt-4">
              <ModelWarning engine={sel.engine} modelId={sel.modelId} models={models} />
            </div>
            {sel.engine && (
              <div className="mt-4">
                <ParamForm
                  schema={engineFormParams(sel.engine, sel.modelId)}
                  values={params}
                  onChange={paramCtl.setValues}
                  disabled={stream.starting}
                  modelFiles={modelFileNames(sel.engine, sel.modelId)}
                />
                <ParamDefaultsActions
                  onReset={paramCtl.resetValues}
                  onSave={() => void paramCtl.saveDefaults()}
                  saving={paramCtl.saving}
                  disabled={stream.starting}
                  message={paramCtl.savedMessage}
                />
              </div>
            )}
          </>
        )}
      </section>

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۲. ورودی (تصویر یا PDF)</h2>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-slate-600">فایل تصویر (PNG، JPG، WEBP، TIFF) یا PDF</span>
              <input
                type="file"
                accept={IMAGE_OR_PDF_FILE_ACCEPT}
                disabled={upload.uploading || stream.starting}
                onChange={(e) => {
                  setLibArtifact(null);
                  void upload.select(e.target.files?.[0] ?? null);
                }}
                className="text-sm"
              />
            </label>
            {upload.uploading && (
              <span className="text-sm text-slate-500">در حال ارسال فایل…</span>
            )}
            {upload.upload && (
              <span className="text-sm text-emerald-700">
                {upload.fileName} — {formatBytes(upload.upload.size)} (آماده)
              </span>
            )}
            {upload.error && (
              <span className="text-sm text-red-700">خطای ارسال فایل: {upload.error}</span>
            )}
          </div>
          <LibraryPicker
            kinds={['image', 'pdf']}
            selected={libArtifact}
            onSelect={(a) => {
              setLibArtifact(a);
              if (a) upload.clear();
            }}
            disabled={stream.starting}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => void startOcr()}
              className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {stream.starting ? 'در حال شروع…' : 'شروع تشخیص متن'}
            </button>
            {(stream.job || upload.upload || libArtifact) && (
              <button
                type="button"
                onClick={resetAll}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm"
              >
                پاک کردن
              </button>
            )}
          </div>
        </div>
      </section>

      {(stream.job || stream.error) && (
        <section className="mb-4 space-y-3">
          {stream.error && (
            <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
              {stream.error}
            </div>
          )}
          {job && (
            <JobStatusBar
              job={job}
              cancelling={stream.cancelling}
              onCancel={() => void stream.cancel()}
              progress={
                stream.progress ??
                (progressPages.length > 0 && job.result?.meta && typeof (job.result.meta as Record<string, unknown>).page_count === 'number'
                  ? {
                      page: progressPages.length,
                      page_count: Number((job.result.meta as Record<string, unknown>).page_count),
                    }
                  : null)
              }
            />
          )}
        </section>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۳. خروجی</h2>
        {terminal && job ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-700">
                تصویر و کادر خطوط {lines.length > 0 ? `(${lines.length} خط)` : ''}
              </h3>
              {showImage && previewUrl ? (
                <div className="overflow-auto rounded border border-slate-200 bg-slate-50 p-2">
                  <div className="relative inline-block max-w-full">
                    <img
                      ref={imgRef}
                      src={previewUrl}
                      alt="ورودی OCR"
                      onLoad={(e) => {
                        const el = e.currentTarget;
                        setImgSize({ w: el.naturalWidth, h: el.naturalHeight });
                      }}
                      className="block max-w-full"
                    />
                    {imgSize &&
                      lines.map((l, i) => {
                        const [x1, y1, x2, y2] = l.box;
                        const left = `${(x1 / imgSize.w) * 100}%`;
                        const top = `${(y1 / imgSize.h) * 100}%`;
                        const width = `${((x2 - x1) / imgSize.w) * 100}%`;
                        const height = `${((y2 - y1) / imgSize.h) * 100}%`;
                        const active = selectedLine === i;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => selectLine(i)}
                            title={l.text}
                            className={`absolute cursor-pointer border-2 ${
                              active
                                ? 'border-red-600 bg-red-500/20'
                                : 'border-sky-500/70 bg-sky-400/10 hover:bg-sky-400/25'
                            }`}
                            style={{ left, top, width, height }}
                          >
                            <span
                              className={`absolute -top-5 right-0 rounded px-1 text-[10px] leading-4 ${
                                active ? 'bg-red-600 text-white' : 'bg-sky-600 text-white'
                              }`}
                            >
                              {i + 1}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  پیش‌نمایش تصویر برای این ورودی در دسترس نیست
                  {isPdfInput ? ' (ورودی PDF است؛ کادرها فقط برای تصویر نمایش داده می‌شوند)' : ''}.
                  فهرست خطوط زیر را می‌توانید ببینید و انتخاب کنید.
                </p>
              )}
              {lines.length > 0 && (
                <ol className="max-h-72 space-y-1 overflow-auto text-sm">
                  {lines.map((l, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => selectLine(i)}
                        className={`w-full rounded border px-2 py-1 text-start ${
                          selectedLine === i
                            ? 'border-red-500 bg-red-50'
                            : 'border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        <span className="me-2 text-xs text-slate-400">{i + 1}.</span>
                        {l.page !== undefined && (
                          <span className="me-2 rounded bg-slate-100 px-1.5 text-xs text-slate-600">
                            صفحه {l.page}
                          </span>
                        )}
                        <span dir="auto">{l.text}</span>
                        {l.confidence !== undefined && (
                          <span className="ms-2 text-xs text-slate-400" dir="ltr">
                            {l.confidence.toFixed(3)}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-700">
                متن استخراج‌شده (قابل ویرایش، راست‌به‌چپ)
              </h3>
              <textarea
                ref={textRef}
                dir="auto"
                rows={16}
                value={text}
                onChange={(e) => setEdited({ jobId: job.id, text: e.target.value })}
                className="w-full rounded border border-slate-300 p-3 text-base leading-8"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void copyText(text).then((ok) => {
                      setCopied(ok);
                      if (ok) window.setTimeout(() => setCopied(false), 1500);
                    })
                  }
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
                >
                  {copied ? 'کپی شد ✓' : 'کپی متن'}
                </button>
                {artifactId && (
                  <a
                    href={artifactMediaUrl(artifactId, true)}
                    className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
                  >
                    دریافت TXT
                  </a>
                )}
                {edited && (
                  <span className="text-xs text-amber-700">
                    متن ویرایش‌شده فقط در این صفحه است؛ فایل TXT خروجی اصلی سرور را دریافت می‌کند.
                  </span>
                )}
              </div>
              {artifactId && (
                <div className="text-sm text-slate-600">
                  شناسه خروجی:{' '}
                  <span className="font-mono" dir="ltr">
                    {artifactId}
                  </span>{' '}
                  —{' '}
                  <a href="/library" className="text-blue-700 underline">
                    مشاهده در کتابخانه
                  </a>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="mb-1 text-sm text-slate-600">متن زنده (partial)</div>
            <pre
              dir="auto"
              className="min-h-24 whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 text-base leading-8"
            >
              {job
                ? stream.committed || 'در حال پردازش…'
                : 'هنوز کاری اجرا نشده است.'}
            </pre>
          </>
        )}
      </section>

      {terminal && artifactId && <SendToMenu artifactId={artifactId} />}
    </Layout>
  );
}
