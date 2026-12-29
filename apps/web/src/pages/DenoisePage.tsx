// /denoise — noise removal with A/B playback (before/after), two waveforms, WAV output,
// offline/streaming mode from the manifest and live microphone (PLAN card 12).
import { useEffect, useState } from 'react';
import { artifactMediaUrl } from '../api/artifacts';
import { getJob } from '../api/jobs';
import { uploadMediaUrl } from '../api/uploads';
import { decodeAudioUrlToMono } from '../audio/wavPlayer';
import Layout from '../components/Layout';
import LibraryPicker from '../components/LibraryPicker';
import EngineSelect from '../components/EngineSelect';
import ParamForm from '../components/ParamForm';
import ParamDefaultsActions from '../components/ParamDefaultsActions';
import JobStatusBar from '../components/JobStatusBar';
import SendToMenu from '../components/SendToMenu';
import NoEngineNotice from '../components/NoEngineNotice';
import ModelWarning from '../components/ModelWarning';
import Waveform from '../components/Waveform';
import AudioPlayer from '../components/AudioPlayer';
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
import { useLiveAudio } from '../hooks/useLiveAudio';
import { useLiveSource } from '../hooks/useLiveSource';
import type { LiveSource } from '../audio/mic';
import { AUDIO_FILE_ACCEPT, cleanParams, engineAudioRate, engineFormParams, modelFileNames } from '../lib/params';
import { formatBytes, formatDuration } from '../lib/format';
import type { ArtifactSummary, Job } from '../types/api';

type InputMode = 'file' | 'mic';

function isTerminal(job: Job | null): boolean {
  return !!job && (job.status === 'done' || job.status === 'error' || job.status === 'cancelled');
}

interface Wave {
  key: string;
  samples: Float32Array;
}

export default function DenoisePage() {
  const { engines, errors } = useEngines();
  const { models } = useModels();
  const micSettings = useMicSettings();
  const liveSource = useLiveSource();
  const sel = useEngineSelection(engines, 'denoise');
  const paramCtl = useEngineParams(sel.engine);
  const params = paramCtl.values;
  const installed = modelInstalledChecker(models);
  const targetRate = engineAudioRate(sel.engine);

  const [mode, setMode] = useState<InputMode>('file');
  const upload = useUpload();
  const [libArtifact, setLibArtifact] = useState<ArtifactSummary | null>(null);
  const audio = useLiveAudio();
  const { push: pushLiveAudio, setMuted: setAudioMuted, reset: resetAudio } = audio;
  const [livePlayback, setLivePlayback] = useState(() => liveSource.source === 'mic');

  const stream = useJobStream({ onAudio: pushLiveAudio });
  const mic = useMicSession(() => undefined, pushLiveAudio);
  const [micJob, setMicJob] = useState<Job | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (mic.phase !== 'connecting' && mic.phase !== 'recording' && mic.phase !== 'finishing') {
      return;
    }
    setAudioMuted(!livePlayback);
  }, [livePlayback, mic.phase, setAudioMuted]);

  useEffect(() => {
    if (mic.phase !== 'recording') return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [mic.phase]);

  // Fetch the job once the mic session closed and keep polling while it is still running:
  // closing the socket must not freeze the UI while the host finishes a long recording.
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

  useTerminalJobSync(stream);

  const activeJob: Job | null = mode === 'file' ? stream.job : (mic.job ?? micJob);
  const terminal = isTerminal(activeJob);
  const artifactId = terminal && activeJob?.status === 'done' ? activeJob.artifact_id : null;

  // ---- input ("before") waveform ----
  const beforeUrl =
    mode === 'file'
      ? upload.upload
        ? uploadMediaUrl(upload.upload.id)
        : libArtifact
          ? artifactMediaUrl(libArtifact.id)
          : null
      : null;
  const beforeKey = beforeUrl ?? '';
  const [beforeWave, setBeforeWave] = useState<Wave | null>(null);

  useEffect(() => {
    if (!beforeUrl) return;
    let cancelled = false;
    decodeAudioUrlToMono(beforeUrl).then((samples) => {
      if (!cancelled) setBeforeWave({ key: beforeUrl, samples });
    });
    return () => {
      cancelled = true;
    };
  }, [beforeUrl]);

  const beforeSamples = beforeWave && beforeWave.key === beforeKey ? beforeWave.samples : null;
  const beforeLoading = !!beforeUrl && beforeSamples === null;

  // ---- output ("after") waveform: prefer the saved artifact, fall back to streamed samples ----
  const afterKey = artifactId ? artifactMediaUrl(artifactId) : '';
  const [afterWave, setAfterWave] = useState<Wave | null>(null);

  useEffect(() => {
    if (!afterKey) return;
    let cancelled = false;
    decodeAudioUrlToMono(afterKey).then((samples) => {
      if (!cancelled) setAfterWave({ key: afterKey, samples });
    });
    return () => {
      cancelled = true;
    };
  }, [afterKey]);

  // Once the artifact exists we decode its WAV; while streaming we draw the PCM received
  // over the WebSocket (updated on every audio chunk, see `audio.receivedSamples`).
  const liveSamples =
    audio.receivedSamples > 0 ? audio.getSamples() : null;
  const afterSamples =
    artifactId !== null
      ? afterWave && afterWave.key === afterKey
        ? afterWave.samples
        : null
      : liveSamples;
  const afterLoading = artifactId !== null && afterSamples === null;

  const canStartFile =
    !!sel.engine &&
    !stream.starting &&
    !upload.uploading &&
    (upload.upload !== null || libArtifact !== null);

  async function startFileJob() {
    if (!sel.engine) return;
    setAudioMuted(false);
    resetAudio();
    const inputs = upload.upload
      ? [{ type: 'audio' as const, upload_id: upload.upload.id }]
      : libArtifact
        ? [{ type: 'audio' as const, artifact_id: libArtifact.id }]
        : [];
    if (inputs.length === 0) return;
    await audio.unlock(targetRate);
    await stream.start({
      engine_id: sel.engine.id,
      model_id: sel.engine.models.length > 0 ? sel.modelId : null,
      params: cleanParams(params),
      inputs,
    });
  }

  function startMic() {
    if (!sel.engine) return;
    setMicJob(null);
    setAudioMuted(!livePlayback);
    // Call mic.start first (it acquires getUserMedia/getDisplayMedia synchronously inside the
    // click gesture); audio.unlock is started without awaiting so it stays in the gesture too.
    void mic.start({
      engine_id: sel.engine.id,
      model_id: sel.engine.models.length > 0 ? sel.modelId : null,
      params: cleanParams(params),
      deviceLabel: micSettings.mic_device_label,
      source: liveSource.source,
    });
    void audio.unlock(targetRate);
  }

  function changeLiveSource(next: LiveSource) {
    if (next !== 'mic' && !liveSource.systemSupported) return;
    liveSource.setSource(next);
    setLivePlayback(next === 'mic');
  }

  function resetAll() {
    setAudioMuted(false);
    resetAudio();
    stream.reset();
    mic.reset();
    setMicJob(null);
    setBeforeWave(null);
    setAfterWave(null);
  }

  const afterMediaUrl = artifactId ? artifactMediaUrl(artifactId) : null;
  const beforeMediaUrl = beforeUrl;

  return (
    <Layout
      title="نویز کنسلینگ (Denoise)"
      subtitle="نویز صدای ضبط‌شده یا زنده (میکروفون/صدای سیستم) را حذف کنید و نتیجه تمیز را بشنوید، ببینید و ذخیره کنید."
      currentPath="/denoise"
    >
      {Object.keys(errors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۱. انتخاب هسته و تنظیمات</h2>
        {sel.engines.length === 0 ? (
          <NoEngineNotice kindLabel="نویز کنسلینگ" />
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
                <span className="text-slate-600">فایل صوتی نویزی</span>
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
                {stream.starting ? 'در حال شروع…' : 'شروع حذف نویز'}
              </button>
              {(stream.job || upload.upload || libArtifact || audio.receivedSamples > 0) && (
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
              صوت میکروفون یا صدای سیستم/تب ویدیوکال به‌صورت زنده به هسته حذف نویز فرستاده می‌شود و
              در صورت روشن بودن «پخش زندهٔ خروجی تمیز»، خروجی تمیز هم‌زمان پخش می‌شود.{' '}
              {sel.engine?.params.mode && (
                <>
                  در حالت «جریان» (
                  <span className="font-mono">mode=streaming</span>) هسته هنگام رسیدن صدا خروجی
                  می‌دهد.
                </>
              )}
            </p>
            <LiveSourcePicker
              value={liveSource.source}
              onChange={changeLiveSource}
              systemSupported={liveSource.systemSupported}
              disabled={
                mic.phase === 'connecting' ||
                mic.phase === 'recording' ||
                mic.phase === 'finishing'
              }
            />
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={livePlayback}
                  onChange={(e) => setLivePlayback(e.target.checked)}
                />
                <span>پخش زندهٔ خروجی تمیز</span>
              </label>
              <p className="text-xs text-slate-500">
                برای میکروفون به‌طور پیش‌فرض روشن و برای صدای سیستم/ترکیبی به‌طور پیش‌فرض خاموش است
                تا صدای ویدیوکال دوبار شنیده نشود؛ خروجی نهایی در هر حال ذخیره می‌شود.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mic.phase === 'idle' || mic.phase === 'closed' ? (
                <button
                  type="button"
                  disabled={!sel.engine}
                  onClick={() => void startMic()}
                  className="rounded bg-red-600 px-4 py-1.5 text-sm text-white hover:bg-red-500 disabled:opacity-50"
                >
                  شروع ضبط زنده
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
                    پایان ضبط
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
        <h2 className="mb-3 text-base font-semibold">۳. مقایسه A/B و موج صوتی</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-700">قبل از حذف نویز (ورودی)</h3>
            <Waveform
              samples={beforeSamples}
              color="#94a3b8"
              loading={beforeLoading}
              label="موج ورودی"
            />
            {beforeMediaUrl && <AudioPlayer src={beforeMediaUrl} label="پخش ورودی اصلی (A)" />}
            {mode === 'mic' && (
              <p className="text-xs text-slate-500">
                صدای خام ورودی هنگام ضبط پخش نمی‌شود؛ پس از پایان، خروجی تمیز ذخیره و قابل پخش
                می‌شود.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-700">بعد از حذف نویز (خروجی)</h3>
            <Waveform
              samples={afterSamples}
              color="#0ea5e9"
              loading={afterLoading}
              label="موج خروجی"
              rate={targetRate}
            />
            {afterMediaUrl ? (
              <AudioPlayer src={afterMediaUrl} label="پخش خروجی تمیز (B)" />
            ) : (
              audio.receivedSamples > 0 && (
                <p className="text-xs text-slate-500">
                  {audio.receivedSamples.toLocaleString('en-US')} نمونه صدای تمیز دریافت و پخش شد؛
                  پس از پایان کار فایل WAV آماده خواهد بود.
                </p>
              )
            )}
          </div>
        </div>
        {terminal && activeJob?.status === 'done' && artifactId && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href={artifactMediaUrl(artifactId, true)}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
            >
              دریافت WAV
            </a>
            <span className="text-xs text-slate-500">
              شناسه خروجی:{' '}
              <span className="font-mono" dir="ltr">
                {artifactId}
              </span>
            </span>
          </div>
        )}
      </section>

      {terminal && artifactId && <SendToMenu artifactId={artifactId} />}
    </Layout>
  );
}
