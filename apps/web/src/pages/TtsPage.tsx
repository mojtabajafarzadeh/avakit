// /tts — text to speech with streaming playback (starts before generation ends), WAV
// output, download and send-to (PLAN card 14).
import { useMemo, useState } from 'react';
import { artifactMediaUrl } from '../api/artifacts';
import Layout from '../components/Layout';
import LibraryPicker from '../components/LibraryPicker';
import EngineSelect from '../components/EngineSelect';
import ParamForm from '../components/ParamForm';
import ParamDefaultsActions from '../components/ParamDefaultsActions';
import JobStatusBar from '../components/JobStatusBar';
import SendToMenu from '../components/SendToMenu';
import NoEngineNotice from '../components/NoEngineNotice';
import ModelWarning from '../components/ModelWarning';
import AudioPlayer from '../components/AudioPlayer';
import { useEngines } from '../hooks/useEngines';
import { useModels } from '../hooks/useModels';
import { useEngineParams } from '../hooks/useEngineParams';
import { useEngineSelection, modelInstalledChecker } from '../hooks/useEngineSelection';
import { useJobStream } from '../hooks/useJobStream';
import { useTerminalJobSync } from '../hooks/useTerminalJobSync';
import { useLiveAudio } from '../hooks/useLiveAudio';
import { useUpload } from '../hooks/useUpload';
import { AUDIO_FILE_ACCEPT, cleanParams, engineFormParams, modelFileNames } from '../lib/params';
import { copyText } from '../lib/download';
import { formatBytes } from '../lib/format';
import type { ArtifactSummary, Job } from '../types/api';

function isTerminal(job: Job | null): boolean {
  return !!job && (job.status === 'done' || job.status === 'error' || job.status === 'cancelled');
}

const SAMPLE_SENTENCES = [
  'سلام، این یک آزمایش ساده از تبدیل متن به گفتار است.',
  'کتاب انسان خردمند در سال ۱۳۹۳ منتشر شد.',
  'من فایل PDF را با نرم‌افزار جدید باز کردم.',
];

export default function TtsPage() {
  const { engines, errors } = useEngines();
  const { models } = useModels();
  const sel = useEngineSelection(engines, 'tts');
  const paramCtl = useEngineParams(sel.engine);
  const params = paramCtl.values;
  const installed = modelInstalledChecker(models);

  const [text, setText] = useState(SAMPLE_SENTENCES[0]);
  const [libArtifact, setLibArtifact] = useState<ArtifactSummary | null>(null);
  const [copied, setCopied] = useState(false);
  const upload = useUpload();
  const [refArtifact, setRefArtifact] = useState<ArtifactSummary | null>(null);
  const audio = useLiveAudio();
  const stream = useJobStream({ onAudio: audio.push });
  const streamJob = stream.job;
  const streamTerminal = isTerminal(streamJob);

  useTerminalJobSync(stream);

  const artifactId =
    streamTerminal && streamJob?.status === 'done' ? streamJob.artifact_id : null;
  // Voice cloning is declared by the engine manifest: an optional audio input plus the
  // engine's own params (`voice_clone`, `voice_consent`). No engine-specific logic here.
  const hasOptionalAudioRef = !!sel.engine?.accepts.some(
    (a) => a.type === 'audio' && a.optional === true,
  );
  const voiceClone = hasOptionalAudioRef && Boolean(params.voice_clone);
  const voiceConsent = Boolean(params.voice_consent);
  const refReady = !voiceClone || upload.upload !== null || refArtifact !== null;
  const canStart =
    !!sel.engine &&
    !stream.starting &&
    (text.trim().length > 0 || libArtifact !== null) &&
    refReady &&
    (!voiceClone || voiceConsent);

  async function startTts() {
    if (!sel.engine) return;
    audio.reset();
    // Unlock Web Audio inside the click handler so streamed chunks play immediately.
    await audio.unlock(24000);
    const inputs = [];
    if (voiceClone) {
      if (upload.upload) {
        inputs.push({ type: 'audio' as const, upload_id: upload.upload.id });
      } else if (refArtifact) {
        inputs.push({ type: 'audio' as const, artifact_id: refArtifact.id });
      }
    }
    if (libArtifact) {
      inputs.push({ type: 'text' as const, artifact_id: libArtifact.id });
    } else {
      inputs.push({ type: 'text' as const, text, lang: String(params.language ?? 'fa') });
    }
    await stream.start({
      engine_id: sel.engine.id,
      model_id: sel.engine.models.length > 0 ? sel.modelId : null,
      params: cleanParams(params),
      inputs,
    });
  }

  function resetAll() {
    audio.reset();
    stream.reset();
  }

  // Build the WAV blob once per finished job: creating it on every render (e.g. while typing
  // or copying) would give AudioPlayer a new `src` and reset playback.
  const streamJobId = streamJob?.id ?? null;
  const wavBlob = useMemo(
    () => (streamTerminal && streamJobId ? audio.wavBlob() : null),
    [streamTerminal, streamJobId, audio.wavBlob],
  );
  const liveCount = audio.receivedSamples;

  return (
    <Layout
      title="متن به صدا (TTS)"
      subtitle="متن فارسی/انگلیسی را به صدا تبدیل کنید؛ پخش هنگام تولید شروع می‌شود."
      currentPath="/tts"
    >
      {Object.keys(errors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۱. انتخاب هسته و تنظیمات</h2>
        {sel.engines.length === 0 ? (
          <NoEngineNotice kindLabel="متن به صدا" />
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
        <h2 className="mb-3 text-base font-semibold">۲. ورودی متن</h2>
        <label className="mb-1 block text-sm text-slate-600">متن برای تلفظ</label>
        <textarea
          dir="auto"
          rows={5}
          value={text}
          disabled={!!libArtifact}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded border border-slate-300 p-3 text-base leading-8 disabled:bg-slate-100"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">نمونه‌ها:</span>
          {SAMPLE_SENTENCES.map((s, i) => (
            <button
              key={i}
              type="button"
              disabled={!!libArtifact}
              onClick={() => setText(s)}
              className="rounded border border-slate-300 px-2 py-0.5 text-slate-700 hover:border-slate-500 disabled:opacity-50"
            >
              {s.length > 32 ? `${s.slice(0, 32)}…` : s}
            </button>
          ))}
        </div>
        {hasOptionalAudioRef && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <h3 className="mb-1 text-sm font-semibold">کپی صدا (اختیاری)</h3>
            <p className="mb-2 text-xs text-slate-600">
              اگر «کپی صدا» را در تنظیمات بالا فعال کنید، صدای شما از یک کلیپ کوتاه صوتی (حداکثر ۵ ثانیه)
              به‌جای صدای آماده (preset) استفاده می‌شود و تیک «اجازه صاحب صدا را دارم» الزامی است.
            </p>
            {voiceClone ? (
              <div className="space-y-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-slate-600">فایل صوتی مرجع (WAV، MP3، OGG، FLAC، M4A، …)</span>
                  <input
                    type="file"
                    accept={AUDIO_FILE_ACCEPT}
                    disabled={upload.uploading || stream.starting}
                    onChange={(e) => {
                      setRefArtifact(null);
                      void upload.select(e.target.files?.[0] ?? null);
                    }}
                    className="text-sm"
                  />
                </label>
                {upload.uploading && (
                  <span className="text-sm text-slate-500">در حال ارسال فایل مرجع…</span>
                )}
                {upload.upload && (
                  <span className="text-sm text-emerald-700">
                    {upload.fileName} — {formatBytes(upload.upload.size)} (آماده)
                  </span>
                )}
                {upload.error && (
                  <span className="text-sm text-red-700">خطای ارسال فایل: {upload.error}</span>
                )}
                <LibraryPicker
                  kinds={['audio']}
                  selected={refArtifact}
                  onSelect={(a) => {
                    setRefArtifact(a);
                    if (a) upload.clear();
                  }}
                  disabled={stream.starting}
                />
                {!voiceConsent && (
                  <div className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                    برای فعال‌سازی کپی صدا باید تیک «اجازه صاحب صدا را دارم» (voice_consent) را بزنید.
                  </div>
                )}
                {voiceConsent && !refReady && (
                  <div className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                    یک فایل صوتی مرجع از بالا یا از کتابخانه انتخاب کنید.
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                برای فعال‌سازی، پارامتر «کپی صدا (voice cloning) از فایل صوتی» را در بخش تنظیمات هسته روشن کنید.
              </p>
            )}
          </div>
        )}
        <div className="mt-3">
          <LibraryPicker
            kinds={['text']}
            selected={libArtifact}
            onSelect={setLibArtifact}
            disabled={stream.starting}
          />
          {libArtifact && (
            <p className="mt-1 text-xs text-amber-700">
              با انتخاب خروجی کتابخانه، متن همان Artifact به‌جای کادر بالا به هسته فرستاده می‌شود.
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canStart}
            onClick={() => void startTts()}
            className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {stream.starting ? 'در حال شروع…' : 'تولید گفتار'}
          </button>
          {(stream.job || liveCount > 0) && (
            <button
              type="button"
              onClick={resetAll}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm"
            >
              پاک کردن
            </button>
          )}
        </div>
      </section>

      {(stream.job || stream.error) && (
        <section className="mb-4 space-y-3">
          {stream.error && (
            <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
              {stream.error}
            </div>
          )}
          {stream.job && (
            <JobStatusBar
              job={stream.job}
              cancelling={stream.cancelling}
              onCancel={() => void stream.cancel()}
              progress={stream.progress}
            />
          )}
        </section>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">۳. خروجی صوتی</h2>
        {stream.job && !streamTerminal && (
          <div className="rounded border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            {liveCount > 0
              ? `در حال پخش زنده: ${liveCount.toLocaleString('en-US')} نمونه دریافت و پخش شد (پخش پیش از پایان تولید شروع شد).`
              : 'در انتظار اولین تکه صدا از هسته… (پخش به‌محض رسیدن شروع می‌شود)'}
          </div>
        )}
        {streamTerminal && stream.job?.status === 'done' && (
          <div className="space-y-3">
            {wavBlob && (
              <AudioPlayer src={wavBlob} label="پخش کامل خروجی" />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {artifactId ? (
                <a
                  href={artifactMediaUrl(artifactId, true)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
                >
                  دریافت WAV
                </a>
              ) : (
                wavBlob && (
                  <button
                    type="button"
                    onClick={() => {
                      const url = URL.createObjectURL(wavBlob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `avakit-tts-${(stream.job?.id ?? '').slice(0, 8)}.wav`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                    className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
                  >
                    دریافت WAV (از حافظه مرورگر)
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() =>
                  void copyText(stream.job?.text ?? text).then((ok) => {
                    setCopied(ok);
                    if (ok) window.setTimeout(() => setCopied(false), 1500);
                  })
                }
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600"
              >
                {copied ? 'کپی شد ✓' : 'کپی متن تلفظ‌شده'}
              </button>
              {artifactId && (
                <span className="text-xs text-slate-500">
                  شناسه خروجی:{' '}
                  <span className="font-mono" dir="ltr">
                    {artifactId}
                  </span>
                </span>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-4">
              <dt className="text-slate-500">زمان کدگذاری</dt>
              <dd>{formatBytes(wavBlob?.size ?? null)}</dd>
              <dt className="text-slate-500">نمونه‌های صوتی</dt>
              <dd dir="ltr">{liveCount.toLocaleString('en-US')}</dd>
              <dt className="text-slate-500">نرخ نمونه‌برداری</dt>
              <dd dir="ltr">{stream.job.audio_rate ?? 24000} Hz</dd>
              <dt className="text-slate-500">مدت</dt>
              <dd dir="ltr">
                {stream.job.audio_rate
                  ? `${(stream.job.audio_samples / stream.job.audio_rate).toFixed(2)} s`
                  : '—'}
              </dd>
            </dl>
          </div>
        )}
        {!stream.job && (
          <p className="text-sm text-slate-500">هنوز خروجی صوتی تولید نشده است.</p>
        )}
      </section>

      {streamTerminal && artifactId && <SendToMenu artifactId={artifactId} />}
    </Layout>
  );
}
