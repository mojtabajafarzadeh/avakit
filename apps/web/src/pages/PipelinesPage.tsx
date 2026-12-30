// /pipelines — graph workflow editor + read-only run canvas for saved pipelines (including the
// three presets seeded by the host). Runs execute the graph on the host with per-node status,
// targeted inputs per unwired required port, artifact links and cancel.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cancelPipelineRun,
  deletePipeline,
  getPipelineRun,
  listPipelines,
  runPipeline,
  type PipelineRunInput,
} from '../api/pipelines';
import Layout from '../components/Layout';
import PipelineEditor from '../components/PipelineEditor';
import WorkflowCanvas from '../components/workflow/WorkflowCanvas';
import WorkflowRunPanel from '../components/workflow/WorkflowRunPanel';
import { useJobEvents } from '../hooks/useJobEvents';
import { useEngines } from '../hooks/useEngines';
import { kindLabel, statusBadge, statusLabel } from '../lib/format';
import { graphFromPipeline } from '../lib/workflow';
import type { Pipeline, PipelineRun } from '../types/api';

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

  const selectedGraph = useMemo(
    () => (selected ? graphFromPipeline(selected, engines) : { nodes: [], edges: [] }),
    [selected, engines],
  );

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

  async function handleEditorSaved(p: Pipeline) {
    setEditing(null);
    setRuns((prev) => {
      if (!(p.id in prev)) return prev;
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    setRunErrors((prev) => ({ ...prev, [p.id]: '' }));
    await load();
    setSelectedId(p.id);
  }

  async function handleDelete(p: Pipeline) {
    if (!window.confirm(`پایپ‌لاین «${p.name}» حذف شود؟`)) return;
    try {
      await deletePipeline(p.id);
      if (selectedId === p.id) setSelectedId(null);
      if (editing?.mode === 'edit' && editing.id === p.id) setEditing(null);
      setRuns((prev) => {
        if (!(p.id in prev)) return prev;
        const next = { ...prev };
        delete next[p.id];
        return next;
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleStartRun(pipelineId: string, inputs: PipelineRunInput[]) {
    setStartingRun(pipelineId);
    setRunErrors((e) => ({ ...e, [pipelineId]: '' }));
    try {
      const run = await runPipeline(pipelineId, inputs);
      setRuns((r) => ({ ...r, [pipelineId]: run }));
    } catch (e) {
      setRunErrors((er) => ({
        ...er,
        [pipelineId]: e instanceof Error ? e.message : String(e),
      }));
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

  return (
    <Layout
      title="پایپ‌لاین‌ها"
      subtitle="ورک‌فلوی گرافی از نودها و سیم‌ها؛ خروجی هر نود می‌تواند به چند نود برسد. خطا در یک نود خروجی‌های قبلی را حفظ می‌کند."
      currentPath="/pipelines"
    >
      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت پایپ‌لاین‌ها: {error}
        </div>
      )}

      <section className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">پایپ‌لاین‌ها</h2>
          <button
            type="button"
            onClick={() => setEditing({ mode: 'new' })}
            className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700"
          >
            ورک‌فلوی جدید
          </button>
        </div>
        {loading && pipelines.length === 0 ? (
          <p className="text-sm text-slate-500">در حال بارگذاری…</p>
        ) : pipelines.length === 0 ? (
          <p className="text-sm text-slate-500">هیچ پایپ‌لاینی ذخیره نشده است.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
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
                    }}
                    className="w-full text-start"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{p.name}</span>
                      {p.preset && (
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-white">
                          preset
                        </span>
                      )}
                      {run && (
                        <span className={`rounded px-2 py-0.5 text-[11px] ${statusBadge(run.status)}`}>
                          آخرین اجرا: {statusLabel(run.status)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {p.nodes.length} نود · {p.edges.length} سیم
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
                      {p.steps.map((st, i) => (
                        <span key={i} className="flex items-center gap-1">
                          {i > 0 && <span className="text-slate-400">←</span>}
                          <span className="rounded bg-slate-100 px-1.5 py-0.5">
                            {kindLabel(st.kind)}
                            {st.engine_id ? ` (${st.engine_id})` : ''}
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

      <section>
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
            یک پایپ‌لاین را برای مشاهدهٔ گراف و اجرا انتخاب کنید، یا ورک‌فلوی جدید بسازید.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{selected.name}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {selected.preset && (
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-white">
                        preset
                      </span>
                    )}
                    <span>
                      {selected.nodes.length} نود · {selected.edges.length} سیم
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditing({ mode: 'edit', id: selected.id })}
                  className="rounded border border-slate-300 px-3 py-1 text-sm hover:border-slate-600"
                >
                  ویرایش گراف
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
              <WorkflowCanvas
                nodes={selectedGraph.nodes}
                edges={selectedGraph.edges}
                engines={engines}
                mode="run"
                run={selectedRun}
                heightClass="h-[55vh] min-h-[360px]"
              />
            </div>

            <WorkflowRunPanel
              key={`${selected.id}:${selected.updated_at}`}
              nodes={selectedGraph.nodes}
              edges={selectedGraph.edges}
              engines={engines}
              run={selectedRun}
              starting={startingRun === selected.id}
              cancelling={cancellingRun === selected.id}
              error={runErrors[selected.id] ?? null}
              onStart={(inputs) => void handleStartRun(selected.id, inputs)}
              onCancel={() => void handleCancel(selected)}
            />
          </div>
        )}
      </section>
    </Layout>
  );
}
