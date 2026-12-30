// Inspector for the selected workflow node: engine/model picker and full manifest param form
// (only differences from manifest + saved engine defaults are stored on the node).
import ModelWarning from '../ModelWarning';
import ParamForm from '../ParamForm';
import { kindLabel } from '../../lib/format';
import { cleanDefaultsParams, engineFormParams, modelFileNames } from '../../lib/params';
import {
  diffFromBaseline,
  engineBaseline,
  KINDS,
  mergeNodeValues,
} from '../../lib/workflow';
import type { EngineDescriptor, ModelStatus, PipelineNode } from '../../types/api';

export interface NodeInspectorProps {
  node: PipelineNode;
  engines: EngineDescriptor[];
  models: ModelStatus[];
  savedDefaults?: Record<string, unknown>;
  disabled?: boolean;
  onChange: (node: PipelineNode) => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function NodeInspector({
  node,
  engines,
  models,
  savedDefaults,
  disabled,
  onChange,
  onDelete,
  onClose,
}: NodeInspectorProps) {
  const engine = node.engine_id
    ? (engines.find((e) => e.id === node.engine_id) ?? null)
    : null;
  const kindEngines = engines.filter((e) => e.kind === node.kind);
  const defaultModelId = engine ? (engine.default_model ?? engine.models[0]?.id ?? '') : '';
  const effectiveModelId = node.model_id || defaultModelId;
  const baseline = engine ? engineBaseline(engine, savedDefaults) : {};
  const values = mergeNodeValues(baseline, node.params);
  const formSchema = engine ? engineFormParams(engine, effectiveModelId) : {};
  const overrideCount = Object.keys(node.params ?? {}).length;
  const hasChanges = Boolean(node.model_id) || overrideCount > 0;

  function changeKind(kind: EngineDescriptor['kind']) {
    onChange({ ...node, kind, engine_id: null, model_id: null, params: {} });
  }
  function changeEngine(engineId: string) {
    onChange({ ...node, engine_id: engineId || null, model_id: null, params: {} });
  }
  function changeModel(modelId: string) {
    onChange({ ...node, model_id: modelId || null });
  }
  function resetDefaults() {
    onChange({ ...node, model_id: null, params: {} });
  }

  return (
    <aside className="flex max-h-[70vh] min-h-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h3 className="text-sm font-semibold">تنظیمات نود</h3>
        <span className="font-mono text-[11px] text-slate-400" dir="ltr">
          {node.id}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="ms-auto rounded px-1.5 text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          title="بستن پنل"
        >
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-36 flex-1 flex-col gap-1 text-xs">
            <span className="text-slate-600">نوع مرحله</span>
            <select
              value={node.kind}
              disabled={disabled}
              onChange={(e) => changeKind(e.target.value as EngineDescriptor['kind'])}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm disabled:opacity-60"
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)} ({k})
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-44 flex-[2] flex-col gap-1 text-xs">
            <span className="text-slate-600">هسته</span>
            <select
              dir="ltr"
              value={node.engine_id ?? ''}
              disabled={disabled}
              onChange={(e) => changeEngine(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm disabled:opacity-60"
            >
              <option value="">خودکار (اولین هسته نصب‌شده)</option>
              {node.engine_id && !kindEngines.some((e) => e.id === node.engine_id) && (
                <option value={node.engine_id}>{node.engine_id} (ناموجود)</option>
              )}
              {kindEngines.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.id}
                </option>
              ))}
            </select>
          </label>
        </div>

        {engine && (
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-slate-600">مدل</span>
            <select
              dir="ltr"
              value={node.model_id ?? ''}
              disabled={disabled}
              onChange={(e) => changeModel(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm disabled:opacity-60"
            >
              <option value="">پیش‌فرض هسته</option>
              {node.model_id && !engine.models.some((m) => m.id === node.model_id) && (
                <option value={node.model_id}>{node.model_id} (ناموجود)</option>
              )}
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

        {!node.engine_id ? (
          <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            این نود روی «خودکار» است؛ هسته، مدل و تنظیمات آن در زمان اجرا از اولین هسته مناسب
            انتخاب می‌شود. برای تنظیم مستقل مدل و تمام پارامترهای هسته، یک هسته مشخص انتخاب کنید.
            {kindEngines.length === 0 && (
              <div className="mt-1 text-amber-900">
                هسته‌ای برای بخش «{kindLabel(node.kind)}» نصب نیست.
              </div>
            )}
          </div>
        ) : !engine ? (
          <div className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            هسته «{node.engine_id}» در فهرست هسته‌های نصب‌شده نیست؛ در زمان اجرا این نود خطا
            می‌دهد.
          </div>
        ) : (
          <>
            <ModelWarning engine={engine} modelId={effectiveModelId} models={models} />
            {node.model_id && !engine.models.some((m) => m.id === node.model_id) && (
              <div className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                مدل «{node.model_id}» در فهرست مدل‌های هسته «{engine.id}» نیست؛ صفحه مدل‌ها را
                بررسی کنید.
              </div>
            )}
            <ParamForm
              idPrefix={`pipeline-node-${node.id}-`}
              schema={formSchema}
              values={values}
              onChange={(next) =>
                onChange({ ...node, params: diffFromBaseline(baseline, next) })
              }
              disabled={disabled}
              modelFiles={modelFileNames(engine, effectiveModelId)}
            />
            <div className="flex flex-wrap items-center gap-3">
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

        <div className="border-t border-slate-200 pt-3">
          <button
            type="button"
            disabled={disabled}
            onClick={onDelete}
            className="rounded border border-red-300 px-3 py-1.5 text-xs text-red-700 hover:border-red-600 disabled:opacity-50"
          >
            حذف نود
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Clean parameters before saving (same rules as the previous linear editor). */
export function cleanNodeParams(
  node: PipelineNode,
  engines: EngineDescriptor[],
): Record<string, unknown> {
  const engine = node.engine_id
    ? (engines.find((e) => e.id === node.engine_id) ?? null)
    : null;
  return engine ? cleanDefaultsParams(engine, node.params ?? {}) : { ...(node.params ?? {}) };
}
