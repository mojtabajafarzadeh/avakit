// /summarize — text summarization with the summarize engines (OpenAI-compatible API or local
// llama.cpp): text input, live partial text, editable result, TXT/JSON export and send-to.
import { useState } from 'react';
import { jobExportUrl } from '../api/jobs';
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
import { useEngineParams } from '../hooks/useEngineParams';
import { useEngineSelection, modelInstalledChecker } from '../hooks/useEngineSelection';
import { useJobStream } from '../hooks/useJobStream';
import { useTerminalJobSync } from '../hooks/useTerminalJobSync';
import { cleanParams, engineFormParams, modelFileNames } from '../lib/params';
import { copyText } from '../lib/download';
import type { ArtifactSummary, Job } from '../types/api';

function isTerminal(job: Job | null): boolean {
  return !!job && (job.status === 'done' || job.status === 'error' || job.status === 'cancelled');
}

export default function SummarizePage() {
  const { engines, errors } = useEngines();
  const { models } = useModels();
  const sel = useEngineSelection(engines, 'summarize');
  const paramCtl = useEngineParams(sel.engine);
  const params = paramCtl.values;
  const installed = modelInstalledChecker(models);

  const [text, setText] = useState('');
  const [libArtifact, setLibArtifact] = useState<ArtifactSummary | null>(null);
  const stream = useJobStream();
  const [edited, setEdited] = useState<{ jobId: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useTerminalJobSync(stream);

  const job = stream.job;
  const terminal = isTerminal(job);
  const artifactId = terminal && job?.status === 'done' ? job.artifact_id : null;
  const rawText = job?.text ?? '';
  const resultText =
    terminal && job ? (edited && edited.jobId === job.id ? edited.text : rawText) : '';
  const liveText = stream.committed + stream.provisional;

  const canStart =
    !!sel.engine &&
    !stream.starting &&
    (text.trim().length > 0 || libArtifact !== null);

  async function startSummarize() {
    if (!sel.engine || stream.starting) return;
    setEdited(null);
    setCopied(false);
    const inputs = libArtifact
      ? [{ type: 'text' as const, artifact_id: libArtifact.id }]
      : text.trim()
        ? [{ type: 'text' as const, text }]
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
    setCopied(false);
    setText('');
    setLibArtifact(null);
  }

  return (
    <Layout
      title="خلاصه‌سازی متن"
      subtitle="متن را با یک API سازگار با OpenAI (سرور محلی یا ابری) یا با llama.cpp داخلی و مدل GGUF خلاصه کنید."
      currentPath="/summarize"
    >
      {Object.keys(errors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۱. انتخاب هسته و تنظیمات</h2>
        {sel.engines.length === 0 ? (
          <NoEngineNotice kindLabel="خلاصه‌سازی" />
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
        <h2 className="mb-3 text-base font-semibold">۲. متن ورودی</h2>
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-slate-600">متن برای خلاصه‌سازی</span>
            <textarea
              dir="auto"
              rows={8}
              value={text}
              disabled={!!libArtifact || stream.starting}
              onChange={(e) => setText(e.target.value)}
              placeholder="متن خود را اینجا بنویسید یا بچسبانید…"
              className="mt-1 w-full rounded border border-slate-300 p-3 text-base leading-8 disabled:bg-slate-100"
            />
          </label>
          <LibraryPicker
            kinds={['text']}
            selected={libArtifact}
            onSelect={(a) => {
              setLibArtifact(a);
            }}
            disabled={stream.starting}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => void startSummarize()}
              className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {stream.starting ? 'در حال شروع…' : 'خلاصه کن'}
            </button>
            {(stream.job || text || libArtifact) && (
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
            />
          )}
        </section>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۳. خروجی</h2>
        {terminal && job ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-700">
              خلاصهٔ متن (قابل ویرایش، راست‌به‌چپ)
            </h3>
            <textarea
              dir="auto"
              rows={14}
              value={resultText}
              onChange={(e) => setEdited({ jobId: job.id, text: e.target.value })}
              className="w-full rounded border border-slate-300 p-3 text-base leading-8"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(resultText).then((ok) => {
                    setCopied(ok);
                    if (ok) window.setTimeout(() => setCopied(false), 1500);
                  })
                }
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                {copied ? 'کپی شد ✓' : 'کپی متن'}
              </button>
              <a
                href={jobExportUrl(job.id, 'txt')}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                دریافت TXT
              </a>
              <a
                href={jobExportUrl(job.id, 'json')}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                دریافت JSON
              </a>
              {edited && (
                <span className="text-xs text-amber-700">
                  متن ویرایش‌شده فقط در این صفحه است؛ فایل‌های دانلودی خروجی اصلی سرور را
                  دریافت می‌کنند.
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
                <a
                  href={`/library?artifact=${encodeURIComponent(artifactId)}`}
                  className="text-blue-700 underline"
                >
                  مشاهده در کتابخانه
                </a>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="mb-1 text-sm text-slate-600">متن زنده (partial)</div>
            <pre
              dir="auto"
              className="min-h-24 whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 text-base leading-8"
            >
              {job ? liveText || 'در حال پردازش…' : 'هنوز کاری اجرا نشده است.'}
            </pre>
          </>
        )}
      </section>

      {terminal && artifactId && <SendToMenu artifactId={artifactId} />}
    </Layout>
  );
}
