// /stt — speech to text from a file or the browser microphone, with live partial text,
// editable result, SRT/TXT/JSON export and send-to (PLAN card 11).
import { useEffect, useState } from 'react';
import { getJob, jobExportUrl } from '../api/jobs';
import Layout from '../components/Layout';
import LibraryPicker from '../components/LibraryPicker';
import EngineSelect from '../components/EngineSelect';
import ParamForm from '../components/ParamForm';
import ParamDefaultsActions from '../components/ParamDefaultsActions';
import JobStatusBar from '../components/JobStatusBar';
import SendToMenu from '../components/SendToMenu';
import NoEngineNotice from '../components/NoEngineNotice';
import ModelWarning from '../components/ModelWarning';
import LiveSourcePicker from '../components/LiveSourcePicker';
import { useEngines } from '../hooks/useEngines';
import { useModels } from '../hooks/useModels';
import { useUpload } from '../hooks/useUpload';
import { useEngineParams } from '../hooks/useEngineParams';
import { useEngineSelection, modelInstalledChecker } from '../hooks/useEngineSelection';
import { useJobStream } from '../hooks/useJobStream';
import { useTerminalJobSync } from '../hooks/useTerminalJobSync';
import { useMicSession } from '../hooks/useMicSession';
import { useMicSettings } from '../hooks/useMicSettings';
import { useLiveSource } from '../hooks/useLiveSource';
import { AUDIO_FILE_ACCEPT, cleanParams, engineFormParams, modelFileNames } from '../lib/params';
import { copyText } from '../lib/download';
import { formatBytes, formatDuration } from '../lib/format';
import type { ArtifactSummary, Job } from '../types/api';

type InputMode = 'file' | 'mic';

function isTerminal(job: Job | null): boolean {
  return !!job && (job.status === 'done' || job.status === 'error' || job.status === 'cancelled');
}

export default function SttPage() {
  const { engines, errors } = useEngines();
  const { models } = useModels();
  const micSettings = useMicSettings();
  const liveSource = useLiveSource();
  const sel = useEngineSelection(engines, 'stt');
  const paramCtl = useEngineParams(sel.engine);
  const params = paramCtl.values;
  const installed = modelInstalledChecker(models);

  const [mode, setMode] = useState<InputMode>('file');
  const upload = useUpload();
  const [libArtifact, setLibArtifact] = useState<ArtifactSummary | null>(null);

  const stream = useJobStream();
  const mic = useMicSession(() => undefined);
  const [micJob, setMicJob] = useState<Job | null>(null);
  const [edited, setEdited] = useState<{ jobId: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (mic.phase !== 'recording') return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [mic.phase]);

  // Fetch the job once the mic session closed (the job may have been produced after the last
  // job event we saw), and keep polling while it is still running: closing the socket must not
  // freeze the UI while the host finishes a long recording.
  useEffect(() => {
    if (mic.phase !== 'closed' || mic.job || !mic.jobId) return;
    const jobId = mic.jobId;
    let cancelled = false;
    let timer: number | null = null;
    const load = () => {
      getJob(jobId)
        .then((j) => {
          if (cancelled) return;
          setMicJob(j);
          if (j.status === 'queued' || j.status === 'running') {
            timer = window.setTimeout(load, 1000);
          }
        })
        .catch(() => {
          if (!cancelled) timer = window.setTimeout(load, 2000);
        });
    };
    void load();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [mic.phase, mic.job, mic.jobId]);

  // Fetch the final job once a REST job reaches a terminal state (text, artifact ids).
  useTerminalJobSync(stream);

  const activeJob: Job | null = mode === 'file' ? stream.job : (mic.job ?? micJob);
  const terminal = isTerminal(activeJob);
  const liveText =
    mode === 'file'
      ? `${stream.committed}${stream.provisional}`
      : `${mic.committed}${mic.provisional}`;
  const finalText =
    terminal && activeJob
      ? activeJob.text ??
        (stream.committed || mic.committed
          ? `${stream.committed || mic.committed}${stream.provisional || mic.provisional}`
          : finalTextFromResult(activeJob))
      : '';
  const resultText =
    terminal && activeJob
      ? edited && edited.jobId === activeJob.id
        ? edited.text
        : finalText
      : '';

  const canStartFile =
    !!sel.engine &&
    !stream.starting &&
    !upload.uploading &&
    (upload.upload !== null || libArtifact !== null);

  async function startFileJob() {
    if (!sel.engine) return;
    setEdited(null);
    const inputs = upload.upload
      ? [{ type: 'audio' as const, upload_id: upload.upload.id }]
      : libArtifact
        ? [{ type: 'audio' as const, artifact_id: libArtifact.id }]
        : [];
    if (inputs.length === 0) return;
    await stream.start({
      engine_id: sel.engine.id,
      model_id: sel.engine.models.length > 0 ? sel.modelId : null,
      params: cleanParams(params),
      inputs,
    });
  }

  async function startMic() {
    if (!sel.engine) return;
    setMicJob(null);
    setEdited(null);
    const p: Record<string, unknown> = cleanParams(params);
    // The microphone language preference from /settings applies to engines that declare a
    // `language` parameter only while the form still has the manifest default; a language the
    // user picked in the form wins. The capture rate is negotiated with the engine by the host.
    const langSchema = sel.engine.params.language;
    if (langSchema && micSettings.mic_language) {
      const def = langSchema.default;
      const atDefault =
        params.language === undefined || (def !== undefined && params.language === def);
      if (atDefault) p.language = micSettings.mic_language;
    }
    await mic.start({
      engine_id: sel.engine.id,
      model_id: sel.engine.models.length > 0 ? sel.modelId : null,
      params: p,
      deviceLabel: micSettings.mic_device_label,
      source: liveSource.source,
    });
  }

  function resetAll() {
    stream.reset();
    mic.reset();
    setMicJob(null);
    setEdited(null);
    setCopied(false);
  }

  return (
    <Layout
      title="صدا به متن (STT)"
      subtitle="فایل صوتی، میکروفون یا صدای سیستم (مثلاً تب ویدیوکال) را به متن فارسی/انگلیسی با زمان‌بندی تبدیل کنید."
      currentPath="/stt"
    >
      {Object.keys(errors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۱. انتخاب هسته و تنظیمات</h2>
        {sel.engines.length === 0 ? (
          <NoEngineNotice kindLabel="صدا به متن" />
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
                  disabled={
                    stream.starting || mic.phase === 'recording' || mic.phase === 'connecting'
                  }
                  modelFiles={modelFileNames(sel.engine, sel.modelId)}
                />
                <ParamDefaultsActions
                  onReset={paramCtl.resetValues}
                  onSave={() => void paramCtl.saveDefaults()}
                  saving={paramCtl.saving}
                  disabled={
                    stream.starting || mic.phase === 'recording' || mic.phase === 'connecting'
                  }
                  message={paramCtl.savedMessage}
                />
              </div>
            )}
          </>
        )}
      </section>

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۲. ورودی</h2>
        <div className="mb-3 flex gap-2">
          <button
            type="button"
            onClick={() => setMode('file')}
            className={`rounded px-3 py-1.5 text-sm ${
              mode === 'file' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white'
            }`}
          >
            فایل صوتی / کتابخانه
          </button>
          <button
            type="button"
            onClick={() => setMode('mic')}
            className={`rounded px-3 py-1.5 text-sm ${
              mode === 'mic' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white'
            }`}
          >
            میکروفون / صدای سیستم (زنده)
          </button>
        </div>

        {mode === 'file' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-slate-600">فایل صوتی (WAV، MP3، OGG، FLAC، M4A، …)</span>
                <input
                  type="file"
                  accept={AUDIO_FILE_ACCEPT}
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
              kinds={['audio']}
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
                disabled={!canStartFile}
                onClick={() => void startFileJob()}
                className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {stream.starting ? 'در حال شروع…' : 'شروع تبدیل'}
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
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              صوت از مرورگر (میکروفون، صدای سیستم/تب ویدیوکال یا ترکیب آن‌ها) ضبط و به‌صورت PCM خام
              از طریق WebSocket به سرور محلی فرستاده می‌شود. دسترسی به میکروفون و صدای سیستم فقط روی{' '}
              <span className="font-mono">localhost</span> در دسترس است.
            </p>
            <LiveSourcePicker
              value={liveSource.source}
              onChange={liveSource.setSource}
              systemSupported={liveSource.systemSupported}
              disabled={
                mic.phase === 'connecting' ||
                mic.phase === 'recording' ||
                mic.phase === 'finishing'
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              {mic.phase === 'idle' || mic.phase === 'closed' ? (
                <button
                  type="button"
                  disabled={!sel.engine}
                  onClick={() => void startMic()}
                  className="rounded bg-red-600 px-4 py-1.5 text-sm text-white hover:bg-red-500 disabled:opacity-50"
                >
                  شروع ضبط
                </button>
              ) : mic.phase === 'connecting' ? (
                <button
                  type="button"
                  disabled
                  className="rounded bg-slate-400 px-4 py-1.5 text-sm text-white"
                >
                  در حال اتصال…
                </button>
              ) : mic.phase === 'recording' ? (
                <>
                  <button
                    type="button"
                    onClick={mic.stop}
                    className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700"
                  >
                    پایان ضبط و نمایش نتیجه
                  </button>
                  <button
                    type="button"
                    onClick={mic.cancel}
                    className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700"
                  >
                    لغو
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled
                  className="rounded bg-slate-400 px-4 py-1.5 text-sm text-white"
                >
                  در حال پایان پردازش…
                </button>
              )}
              {mic.phase === 'recording' && mic.startedAt && (
                <span className="flex items-center gap-2 text-sm text-red-700">
                  <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-red-600" />
                  در حال ضبط: {formatDuration((now - mic.startedAt) / 1000)} ·{' '}
                  {formatBytes(mic.bytesSent)} ارسال‌شده
                </span>
              )}
              {(mic.phase === 'closed' || mic.phase === 'idle') && mic.jobId && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                >
                  پاک کردن
                </button>
              )}
            </div>
            {mic.error && (
              <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
                <div className="font-semibold">خطا: {mic.error.code}</div>
                {mic.error.message && <div>{mic.error.message}</div>}
              </div>
            )}
          </div>
        )}
      </section>

      {(stream.job || (mode === 'file' && stream.error) || (mode === 'mic' && activeJob)) && (
        <section className="mb-4 space-y-3">
          {mode === 'file' && stream.error && (
            <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
              {stream.error}
            </div>
          )}
          {activeJob && (
            <JobStatusBar
              job={activeJob}
              cancelling={stream.cancelling}
              onCancel={
                mode === 'file'
                  ? () => void stream.cancel()
                  : mic.phase === 'recording'
                    ? mic.cancel
                    : undefined
              }
              progress={mode === 'file' ? stream.progress : mic.progress}
            />
          )}
        </section>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۳. خروجی متن</h2>
        {terminal && activeJob ? (
          <>
            <label className="mb-1 block text-sm text-slate-600">
              متن نتیجه (قبل از کپی می‌توانید ویرایش کنید)
            </label>
            <textarea
              dir="auto"
              value={resultText}
              onChange={(e) => setEdited({ jobId: activeJob.id, text: e.target.value })}
              rows={10}
              className="w-full rounded border border-slate-300 p-3 text-base leading-8"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a
                href={jobExportUrl(activeJob.id, 'txt')}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                دریافت TXT
              </a>
              <a
                href={jobExportUrl(activeJob.id, 'srt')}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                دریافت SRT
              </a>
              <a
                href={jobExportUrl(activeJob.id, 'json')}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                دریافت JSON
              </a>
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
              {edited && (
                <span className="text-xs text-amber-700">
                  فایل‌های TXT/SRT/JSON خروجی اصلی سرور را دریافت می‌کنند، نه متن ویرایش‌شده.
                </span>
              )}
            </div>
            {activeJob.artifact_id && (
              <div className="mt-3 text-sm text-slate-600">
                شناسه خروجی ذخیره‌شده:{' '}
                <span className="font-mono" dir="ltr">
                  {activeJob.artifact_id}
                </span>{' '}
                —{' '}
                <a href="/library" className="text-blue-700 underline">
                  مشاهده در کتابخانه
                </a>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="mb-1 text-sm text-slate-600">متن زنده (partial)</div>
            <pre
              dir="auto"
              className="min-h-24 whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 text-base leading-8"
            >
              {liveText || (activeJob ? 'در حال پردازش…' : 'هنوز کاری اجرا نشده است.')}
            </pre>
          </>
        )}
      </section>

      {terminal && activeJob?.artifact_id && <SendToMenu artifactId={activeJob.artifact_id} />}
    </Layout>
  );
}

function finalTextFromResult(job: Job): string {
  const t = job.result?.text;
  return typeof t === 'string' ? t : '';
}
