// /pipelines — saved linear pipelines (3 presets seeded by the host), run with inputs,
// per-step status/artifacts, cancel (PLAN card 16).
import { useCallback, useEffect, useState } from 'react';
import {
  cancelPipelineRun,
  deletePipeline,
  getPipelineRun,
  listPipelines,
  runPipeline,
} from '../api/pipelines';
import Layout from '../components/Layout';
import LibraryPicker from '../components/LibraryPicker';
import PipelineEditor from '../components/PipelineEditor';
import { useUpload } from '../hooks/useUpload';
import { useJobEvents } from '../hooks/useJobEvents';
import { useEngines } from '../hooks/useEngines';
import { kindLabel, statusBadge, statusLabel } from '../lib/format';
import { AUDIO_FILE_ACCEPT, IMAGE_OR_PDF_FILE_ACCEPT } from '../lib/params';
import type {
  ArtifactKind,
  ArtifactSummary,
  Pipeline,
  PipelineRun,
} from '../types/api';

function inputKindsFor(p: Pipeline): ArtifactKind[] {
  const first = p.steps[0]?.kind ?? 'stt';
  if (first === 'tts' || first === 'summarize' || first === 'translate') return ['text'];
  if (first === 'ocr') return ['image', 'pdf'];
  return ['audio'];
}

function runFinished(run: PipelineRun | null): boolean {
  return !!run && (run.status === 'done' || run.status === 'error' || run.status === 'cancelled');
}

export default function PipelinesPage() {
  const { engines } = useEngines();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ mode: 'new' } | { mode: 'edit'; id: string } | null>(
    null,
  );

  // run state per pipeline id
  const [runs, setRuns] = useState<Record<string, PipelineRun>>({});
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});
  const [startingRun, setStartingRun] = useState<string | null>(null);
  const [cancellingRun, setCancellingRun] = useState<string | null>(null);

  const [textInput, setTextInput] = useState('');
  const upload = useUpload();
  const [libArtifact, setLibArtifact] = useState<ArtifactSummary | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listPipelines();
      setPipelines(res.pipelines);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listPipelines()
      .then((res) => {
        if (cancelled) return;
        setPipelines(res.pipelines);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = pipelines.find((p) => p.id === selectedId) ?? null;
  const editorPipeline =
    editing?.mode === 'edit' ? (pipelines.find((p) => p.id === editing.id) ?? null) : null;
  const selectedRun = selectedId ? (runs[selectedId] ?? null) : null;

  // Live updates from /ws while a run is active.
  useJobEvents((ev) => {
    if (ev.event === 'pipeline://terminal') {
      const run = ev.run as PipelineRun | undefined;
      if (run) setRuns((r) => ({ ...r, [run.pipeline_id]: run }));
    } else if (ev.event === 'pipeline://step' || ev.event === 'pipeline://started') {
      const pid = ev.pipeline_id as string | undefined;
      const runId = ev.run_id as string | undefined;
      if (pid && runId) {
        void getPipelineRun(runId)
          .then((run) => setRuns((r) => ({ ...r, [pid]: run })))
          .catch(() => undefined);
      }
    }
  });

  // Poll the active run as a fallback for missed WebSocket events.
  const activeRunId =
    selectedRun && !runFinished(selectedRun) ? selectedRun.run_id : null;
  const activeRunPid = selectedRun?.pipeline_id ?? null;
  useEffect(() => {
    if (!activeRunId || !activeRunPid) return;
    let cancelled = false;
    const id = window.setInterval(() => {
      getPipelineRun(activeRunId)
        .then((run) => {
          if (!cancelled) setRuns((r) => ({ ...r, [activeRunPid]: run }));
        })
        .catch(() => undefined);
    }, 700);
    getPipelineRun(activeRunId)
      .then((run) => {
        if (!cancelled) setRuns((r) => ({ ...r, [activeRunPid]: run }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [activeRunId, activeRunPid]);

  // When a new pipeline is selected, load its latest known run? The host keeps runs in memory
  // only; we show the last run of this browser session.
  const inputKinds = selected ? inputKindsFor(selected) : [];
  const needsText = inputKinds.includes('text');
  const needsFile = inputKinds.includes('audio') || inputKinds.includes('image') || inputKinds.includes('pdf');
  const fileAccept =
    inputKinds.includes('audio') ? AUDIO_FILE_ACCEPT : IMAGE_OR_PDF_FILE_ACCEPT;

  async function handleEditorSaved(p: Pipeline) {
    setEditing(null);
    await load();
    setSelectedId(p.id);
  }

  async function handleDelete(p: Pipeline) {
    if (!window.confirm(`پایپ‌لاین «${p.name}» حذف شود؟`)) return;
    try {
      await deletePipeline(p.id);
      if (selectedId === p.id) setSelectedId(null);
      if (editing?.mode === 'edit' && editing.id === p.id) setEditing(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleRun(p: Pipeline) {
    setStartingRun(p.id);
    setRunErrors((e) => ({ ...e, [p.id]: '' }));
    try {
      const kinds = inputKindsFor(p);
      let inputs: Parameters<typeof runPipeline>[1] = [];
      if (kinds.includes('text')) {
        if (libArtifact) inputs = [{ type: 'text', artifact_id: libArtifact.id }];
        else if (textInput.trim()) inputs = [{ type: 'text', text: textInput, lang: 'fa' }];
        else throw new Error('متن ورودی را وارد کنید یا یک Artifact متنی انتخاب کنید.');
      } else if (upload.upload) {
        inputs = [
          {
            type: kinds.includes('audio') ? 'audio' : 'file',
            upload_id: upload.upload.id,
          },
        ];
      } else if (libArtifact) {
        inputs = [
          {
            type: kinds.includes('audio') ? 'audio' : 'file',
            artifact_id: libArtifact.id,
          },
        ];
      } else {
        throw new Error('فایل ورودی (یا Artifact از کتابخانه) را انتخاب کنید.');
      }
      const run = await runPipeline(p.id, inputs);
      setRuns((r) => ({ ...r, [p.id]: run }));
    } catch (e) {
      setRunErrors((er) => ({ ...er, [p.id]: e instanceof Error ? e.message : String(e) }));
    } finally {
      setStartingRun(null);
    }
  }

  async function handleCancel(p: Pipeline) {
    const run = runs[p.id];
    if (!run) return;
    setCancellingRun(p.id);
    try {
      const next = await cancelPipelineRun(run.run_id);
      setRuns((r) => ({ ...r, [p.id]: next }));
    } catch (e) {
      setRunErrors((er) => ({ ...er, [p.id]: e instanceof Error ? e.message : String(e) }));
    } finally {
      setCancellingRun(null);
    }
  }

  const busyRun = selectedRun && !runFinished(selectedRun);

  return (
    <Layout
      title="پایپ‌لاین‌ها"
      subtitle="زنجیره خطی از مراحل پردازش؛ خروجی هر مرحله ورودی مرحله بعد است. خطا در یک مرحله خروجی مراحل قبل را حفظ می‌کند."
      currentPath="/pipelines"
    >
      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت پایپ‌لاین‌ها: {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">پایپ‌لاین‌های ذخیره‌شده</h2>
            <button
              type="button"
              onClick={() => setEditing({ mode: 'new' })}
              className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700"
            >
              پایپ‌لاین جدید
            </button>
          </div>
          {loading && pipelines.length === 0 ? (
            <p className="text-sm text-slate-500">در حال بارگذاری…</p>
          ) : pipelines.length === 0 ? (
            <p className="text-sm text-slate-500">هیچ پایپ‌لاینی ذخیره نشده است.</p>
          ) : (
            <ul className="space-y-2">
              {pipelines.map((p) => {
                const run = runs[p.id];
                return (
                  <li
                    key={p.id}
                    className={`rounded-lg border bg-white p-3 shadow-sm ${
                      selectedId === p.id ? 'border-slate-800 ring-1 ring-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(p.id);
                        setEditing(null);
                        setLibArtifact(null);
                        upload.clear();
                      }}
                      className="w-full text-start"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{p.name}</span>
                        {p.preset && (
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-white">
                            preset
                          </span>
                        )}
                        {run && (
                          <span className={`rounded px-2 py-0.5 text-xs ${statusBadge(run.status)}`}>
                            آخرین اجرا: {statusLabel(run.status)}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-600">
                        {p.steps.map((st, i) => (
                          <span key={i} className="flex items-center gap-1">
                            {i > 0 && <span className="text-slate-400">←</span>}
                            <span className="rounded bg-slate-100 px-2 py-0.5">
                              {kindLabel(st.kind)}
                              {st.engine_id ? ` (${st.engine_id})` : ''}
                              {st.model_id ? ` · ${st.model_id}` : ''}
                            </span>
                          </span>
                        ))}
                      </div>
                    </button>
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleDelete(p)}
                        className="rounded border border-red-300 px-2 py-0.5 text-xs text-red-700 hover:border-red-600"
                      >
                        حذف
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-3">
          {editing ? (
            <PipelineEditor
              key={editing.mode === 'edit' ? editing.id : 'new'}
              pipeline={editing.mode === 'edit' ? editorPipeline : null}
              engines={engines}
              onSaved={(p) => void handleEditorSaved(p)}
              onCancel={() => setEditing(null)}
            />
          ) : !selected ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              یک پایپ‌لاین را برای اجرا انتخاب کنید.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold">{selected.name}</h2>
                  <button
                    type="button"
                    onClick={() => setEditing({ mode: 'edit', id: selected.id })}
                    className="rounded border border-slate-300 px-3 py-1 text-sm hover:border-slate-600"
                  >
                    ویرایش
                  </button>
                </div>
                <ol className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  {selected.steps.map((st, i) => (
                    <li key={i} className="flex items-center gap-2">
                      {i > 0 && <span className="text-slate-400">←</span>}
                      <span className="rounded bg-slate-100 px-2 py-0.5">
                        {i + 1}. {kindLabel(st.kind)}
                        {st.engine_id ? (
                          <span className="font-mono text-xs"> ({st.engine_id})</span>
                        ) : (
                          <span className="text-xs text-slate-500"> (خودکار)</span>
                        )}
                        {st.model_id && (
                          <span className="font-mono text-xs text-slate-500"> / {st.model_id}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h3 className="mb-3 text-sm font-semibold">ورودی اجرا</h3>
                {needsText && (
                  <div className="mb-3 space-y-2">
                    <label className="block text-sm text-slate-600">متن ورودی</label>
                    <textarea
                      dir="auto"
                      rows={4}
                      value={textInput}
                      disabled={!!libArtifact || !!busyRun}
                      onChange={(e) => setTextInput(e.target.value)}
                      className="w-full rounded border border-slate-300 p-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                )}
                {needsFile && (
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      accept={fileAccept}
                      disabled={upload.uploading || !!busyRun}
                      onChange={(e) => {
                        setLibArtifact(null);
                        void upload.select(e.target.files?.[0] ?? null);
                      }}
                      className="text-sm"
                    />
                    {upload.uploading && (
                      <span className="text-sm text-slate-500">در حال ارسال فایل…</span>
                    )}
                    {upload.upload && (
                      <span className="text-sm text-emerald-700">
                        {upload.fileName} (آماده)
                      </span>
                    )}
                    {upload.error && (
                      <span className="text-sm text-red-700">{upload.error}</span>
                    )}
                  </div>
                )}
                <div className="mb-3">
                  <LibraryPicker
                    kinds={inputKinds}
                    selected={libArtifact}
                    onSelect={(a) => {
                      setLibArtifact(a);
                      if (a) upload.clear();
                    }}
                    disabled={!!busyRun}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={startingRun === selected.id || !!busyRun}
                    onClick={() => void handleRun(selected)}
                    className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {startingRun === selected.id
                      ? 'در حال شروع…'
                      : busyRun
                        ? 'در حال اجرا…'
                        : 'اجرای پایپ‌لاین'}
                  </button>
                  {busyRun && (
                    <button
                      type="button"
                      disabled={cancellingRun === selected.id}
                      onClick={() => void handleCancel(selected)}
                      className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:border-red-600 disabled:opacity-50"
                    >
                      {cancellingRun === selected.id ? 'در حال لغو…' : 'لغو اجرا'}
                    </button>
                  )}
                  {runErrors[selected.id] && (
                    <span className="text-sm text-red-700">{runErrors[selected.id]}</span>
                  )}
                </div>
              </div>

              {selectedRun && (
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-3">
                    <h3 className="text-sm font-semibold">وضعیت اجرا</h3>
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadge(selectedRun.status)}`}
                    >
                      {statusLabel(selectedRun.status)}
                    </span>
                    <span className="font-mono text-xs text-slate-500" dir="ltr">
                      {selectedRun.run_id.slice(0, 12)}
                    </span>
                  </div>
                  {selectedRun.error_message && (
                    <div className="mb-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
                      {selectedRun.error_code}: {selectedRun.error_message}
                      {selectedRun.error_step !== null && (
                        <span> (مرحله {selectedRun.error_step + 1})</span>
                      )}
                    </div>
                  )}
                  <ol className="space-y-2">
                    {selected.steps.map((st, i) => {
                      const stepRec = selectedRun.steps.find((s) => s.index === i);
                      const status = stepRec?.status ?? 'pending';
                      return (
                        <li
                          key={i}
                          className="rounded border border-slate-200 p-3 text-sm"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                              {i + 1}. {kindLabel(st.kind)}
                            </span>
                            {stepRec?.engine_id && (
                              <span className="font-mono text-xs text-slate-500">
                                {stepRec.engine_id}
                              </span>
                            )}
                            <span
                              className={`rounded px-2 py-0.5 text-xs ${statusBadge(status)}`}
                            >
                              {statusLabel(status)}
                            </span>
                            {stepRec?.job_id && (
                              <span className="font-mono text-xs text-slate-400" dir="ltr">
                                job {stepRec.job_id.slice(0, 8)}
                              </span>
                            )}
                          </div>
                          {(stepRec?.error_code || stepRec?.error_message) && (
                            <div className="mt-1 text-xs text-red-700">
                              {stepRec.error_code}: {stepRec.error_message}
                            </div>
                          )}
                          {stepRec?.text && (
                            <pre
                              dir="auto"
                              className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-sm"
                            >
                              {stepRec.text}
                            </pre>
                          )}
                          {stepRec?.artifact_id && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                              <span className="text-slate-500">خروجی:</span>
                              <span className="font-mono" dir="ltr">
                                {stepRec.artifact_id}
                              </span>
                              <a
                                href={`/library?artifact=${encodeURIComponent(stepRec.artifact_id)}`}
                                className="text-blue-700 underline"
                              >
                                مشاهده در کتابخانه
                              </a>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {selectedRun.artifacts.length > 0 && (
                    <div className="mt-3 text-sm text-slate-600">
                      خروجی‌های تولیدشده ({selectedRun.artifacts.length}):{' '}
                      {selectedRun.artifacts.map((id) => (
                        <span key={id} className="me-2 font-mono text-xs" dir="ltr">
                          {id.slice(0, 8)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
