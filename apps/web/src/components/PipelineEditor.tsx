// Shared pipeline editor: one card per step with its own engine, model and full manifest params.
// Only values changed from the engine's defaults (manifest + saved defaults) are stored per node.
import { useEffect, useState } from 'react';
import { getEngineDefaults } from '../api/engines';
import { createPipeline, updatePipeline, type PipelineStepInput } from '../api/pipelines';
import { useModels } from '../hooks/useModels';
import { kindLabel } from '../lib/format';
import { cleanDefaultsParams, defaultParams, engineFormParams, modelFileNames } from '../lib/params';
import type { EngineDescriptor, ModelStatus, ParamSchema, Pipeline } from '../types/api';
import ModelWarning from './ModelWarning';
import ParamForm from './ParamForm';

const KINDS: EngineDescriptor['kind'][] = [
  'stt',
  'tts',
  'denoise',
  'ocr',
  'summarize',
  'translate',
];

function emptyStep(kind: EngineDescriptor['kind'] = 'stt'): PipelineStepInput {
  return { kind, engine_id: null, model_id: null, params: {} };
}

function engineBaseline(
  engine: EngineDescriptor,
  saved: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...defaultParams(engine) };
  if (saved) {
    for (const key of Object.keys(engine.params)) {
      if (key in saved) out[key] = saved[key];
    }
  }
  return out;
}

function mergeValues(
  baseline: Record<string, unknown>,
  params: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...baseline };
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) out[key] = value;
    }
  }
  return out;
}

function diffFromBaseline(
  baseline: Record<string, unknown>,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(baseline), ...Object.keys(values)]);
  for (const key of keys) {
    const value = values[key];
    if (value === undefined) continue;
    if (Object.is(value, baseline[key])) continue;
    out[key] = value;
  }
  return out;
}

interface NodeCardProps {
  index: number;
  step: PipelineStepInput;
  engines: EngineDescriptor[];
  models: ModelStatus[];
  savedDefaults: Record<string, unknown> | undefined;
  disabled: boolean;
  canRemove: boolean;
  onChange: (next: PipelineStepInput) => void;
  onRemove: () => void;
}

function NodeCard({
  index,
  step,
  engines,
  models,
  savedDefaults,
  disabled,
  canRemove,
  onChange,
  onRemove,
}: NodeCardProps) {
  const engine = step.engine_id
    ? (engines.find((e) => e.id === step.engine_id) ?? null)
    : null;
  const kindEngines = engines.filter((e) => e.kind === step.kind);
  const defaultModelId = engine ? (engine.default_model ?? engine.models[0]?.id ?? '') : '';
  const effectiveModelId = step.model_id || defaultModelId;
  const baseline: Record<string, unknown> = engine
    ? engineBaseline(engine, savedDefaults)
    : {};
  const values = mergeValues(baseline, step.params);
  const formSchema: Record<string, ParamSchema> = engine
    ? engineFormParams(engine, effectiveModelId)
    : {};
  const overrideCount = Object.keys(step.params ?? {}).length;
  const hasChanges = Boolean(step.model_id) || overrideCount > 0;

  function changeKind(kind: EngineDescriptor['kind']) {
    onChange({ ...step, kind, engine_id: null, model_id: null, params: {} });
  }
  function changeEngine(engineId: string) {
    onChange({ ...step, engine_id: engineId || null, model_id: null, params: {} });
  }
  function changeModel(modelId: string) {
    onChange({ ...step, model_id: modelId || null });
  }
  function resetDefaults() {
    onChange({ ...step, model_id: null, params: {} });
  }

  return (
    <fieldset
      disabled={disabled}
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <legend className="px-1 text-sm font-semibold">مرحله {index + 1}</legend>
      {canRemove && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={onRemove} className="text-xs text-red-700 underline">
            حذف مرحله
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-600">نوع مرحله</span>
          <select
            value={step.kind}
            onChange={(e) => changeKind(e.target.value as EngineDescriptor['kind'])}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {kindLabel(k)} ({k})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-600">هسته</span>
          <select
            dir="ltr"
            value={step.engine_id ?? ''}
            onChange={(e) => changeEngine(e.target.value)}
            className="min-w-44 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
          >
            <option value="">خودکار (اولین هسته نصب‌شده)</option>
            {kindEngines.map((e) => (
              <option key={e.id} value={e.id}>
                {e.id}
              </option>
            ))}
          </select>
        </label>
        {engine && (
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-slate-600">مدل</span>
            <select
              dir="ltr"
              value={step.model_id ?? ''}
              onChange={(e) => changeModel(e.target.value)}
              className="min-w-56 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
            >
              <option value="">پیش‌فرض هسته</option>
              {engine.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                  {m.default ? ' (پیش‌فرض)' : ''}
                  {m.source === 'api' ? ' (API)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {!step.engine_id ? (
        <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          این نود روی «خودکار» است؛ هسته، مدل و تنظیمات آن در زمان اجرا از اولین هسته مناسب انتخاب
          می‌شود. برای تنظیم مستقل مدل و تمام پارامترهای هسته، یک هسته مشخص انتخاب کنید.
          {kindEngines.length === 0 && (
            <div className="mt-1 text-amber-900">
              هسته‌ای برای بخش «{kindLabel(step.kind)}» نصب نیست.
            </div>
          )}
        </div>
      ) : !engine ? (
        <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          هسته «{step.engine_id}» در فهرست هسته‌های نصب‌شده نیست؛ در زمان اجرا این مرحله خطا می‌دهد.
        </div>
      ) : (
        <>
          <div className="mt-3">
            <ModelWarning engine={engine} modelId={effectiveModelId} models={models} />
          </div>
          {step.model_id && !engine.models.some((m) => m.id === step.model_id) && (
            <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              مدل «{step.model_id}» در فهرست مدل‌های هسته «{engine.id}» نیست؛ صفحه مدل‌ها را بررسی کنید.
            </div>
          )}
          <div className="mt-4">
            <ParamForm
              idPrefix={`pipeline-node-${index}-`}
              schema={formSchema}
              values={values}
              onChange={(next) =>
                onChange({ ...step, params: diffFromBaseline(baseline, next) })
              }
              disabled={disabled}
              modelFiles={modelFileNames(engine, effectiveModelId)}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={resetDefaults}
              disabled={disabled || !hasChanges}
              className="text-xs text-slate-500 underline disabled:opacity-50"
            >
              بازگرداندن به پیش‌فرض‌های هسته
            </button>
            {overrideCount > 0 && (
              <span className="text-xs text-slate-400">
                {overrideCount} تنظیم تغییر یافته در این نود
              </span>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}

export interface PipelineEditorProps {
  /** Existing pipeline to edit, or null to create a new one. */
  pipeline: Pipeline | null;
  engines: EngineDescriptor[];
  onSaved: (pipeline: Pipeline) => void;
  onCancel: () => void;
}

export default function PipelineEditor({
  pipeline,
  engines,
  onSaved,
  onCancel,
}: PipelineEditorProps) {
  const [name, setName] = useState(pipeline?.name ?? '');
  const [steps, setSteps] = useState<PipelineStepInput[]>(() =>
    pipeline
      ? pipeline.steps.map((st) => ({
          kind: st.kind,
          engine_id: st.engine_id,
          model_id: st.model_id,
          params: { ...(st.params ?? {}) },
        }))
      : [emptyStep()],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedDefaults, setSavedDefaults] = useState<Record<string, Record<string, unknown>>>({});
  const { models } = useModels();

  const engineIdsKey = Array.from(
    new Set(
      steps
        .map((st) => st.engine_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  )
    .sort()
    .join(',');

  useEffect(() => {
    const ids = engineIdsKey ? engineIdsKey.split(',') : [];
    if (ids.length === 0) return;
    let cancelled = false;
    for (const id of ids) {
      getEngineDefaults(id)
        .then((res) => {
          if (cancelled) return;
          const values = res.values && typeof res.values === 'object' ? res.values : {};
          setSavedDefaults((prev) => ({ ...prev, [id]: values }));
        })
        .catch(() => {
          // Older host or a missing engine: manifest defaults still work.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [engineIdsKey]);

  function updateStep(index: number, next: PipelineStepInput) {
    setSteps((prev) => prev.map((st, i) => (i === index ? next : st)));
  }

  function removeStep(index: number) {
    setSteps((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSave() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('نام پایپ‌لاین را وارد کنید.');
      return;
    }
    if (steps.length === 0) {
      setError('پایپ‌لاین باید حداقل یک مرحله داشته باشد.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: PipelineStepInput[] = steps.map((st) => {
        const engine = st.engine_id
          ? (engines.find((e) => e.id === st.engine_id) ?? null)
          : null;
        return {
          kind: st.kind,
          engine_id: st.engine_id ?? null,
          model_id: st.model_id ?? null,
          params: engine
            ? cleanDefaultsParams(engine, st.params ?? {})
            : { ...(st.params ?? {}) },
        };
      });
      const saved = pipeline
        ? await updatePipeline(pipeline.id, trimmed, payload)
        : await createPipeline(trimmed, payload);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-300 bg-slate-50 p-4 shadow-sm">
      <h2 className="mb-3 text-base font-semibold">
        {pipeline ? `ویرایش پایپ‌لاین «${pipeline.name}»` : 'پایپ‌لاین جدید'}
      </h2>
      <label className="mb-4 block text-sm">
        <span className="text-slate-600">نام پایپ‌لاین</span>
        <input
          type="text"
          value={name}
          disabled={saving}
          onChange={(e) => setName(e.target.value)}
          placeholder="نام پایپ‌لاین"
          className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-60"
        />
      </label>
      <div className="space-y-4">
        {steps.map((step, i) => (
          <NodeCard
            key={i}
            index={i}
            step={step}
            engines={engines}
            models={models}
            savedDefaults={step.engine_id ? savedDefaults[step.engine_id] : undefined}
            disabled={saving}
            canRemove={steps.length > 1}
            onChange={(next) => updateStep(i, next)}
            onRemove={() => removeStep(i)}
          />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {steps.length < 10 && (
          <button
            type="button"
            disabled={saving}
            onClick={() => setSteps((prev) => [...prev, emptyStep()])}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600 disabled:opacity-50"
          >
            + افزودن مرحله
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {saving ? 'در حال ذخیره…' : 'ذخیره پایپ‌لاین'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600 disabled:opacity-50"
        >
          لغو
        </button>
      </div>
      {error && (
        <div className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
          {error}
        </div>
      )}
    </section>
  );
}
