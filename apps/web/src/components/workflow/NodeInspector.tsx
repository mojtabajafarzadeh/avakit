// Inspector for the selected workflow node: endpoint nodes edit their name and typed ports;
// engine nodes keep the engine/model picker and full manifest param form (only differences from
// manifest + saved engine defaults are stored on the node).
import ModelWarning from '../ModelWarning';
import ParamForm from '../ParamForm';
import { kindLabel } from '../../lib/format';
import { cleanDefaultsParams, engineFormParams, modelFileNames } from '../../lib/params';
import {
  diffFromBaseline,
  engineBaseline,
  isEndpointKind,
  KINDS,
  mergeNodeValues,
  nextPortId,
  PORT_TYPES,
  typeLabel,
} from '../../lib/workflow';
import type {
  EngineDescriptor,
  ModelStatus,
  PipelineNode,
  PipelinePort,
} from '../../types/api';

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
  const endpoint = isEndpointKind(node.kind);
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

  const ports = node.ports ?? [];

  function addPort() {
    const id = nextPortId(ports);
    const port: PipelinePort = { id, label: 'متن', type: 'text' };
    onChange({ ...node, ports: [...ports, port] });
  }
  function updatePort(id: string, patch: Partial<PipelinePort>) {
    onChange({
      ...node,
      ports: ports.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  }
  function removePort(id: string) {
    onChange({ ...node, ports: ports.filter((p) => p.id !== id) });
  }

  const title = endpoint
    ? node.kind === 'input'
      ? 'تنظیمات نود ورودی'
      : 'تنظیمات نود خروجی'
    : 'تنظیمات نود';

  return (
    <aside className="flex max-h-[70vh] min-h-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h3 className="text-sm font-semibold">{title}</h3>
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
        {endpoint ? (
          <>
            <div
              className={`rounded border p-2 text-xs leading-5 ${
                node.kind === 'input'
                  ? 'border-sky-300 bg-sky-50 text-sky-900'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900'
              }`}
            >
              {node.kind === 'input'
                ? 'نود ورودی فقط سوکت ارسال دارد. هر پورتی که به نودی وصل باشد هنگام اجرا یک فیلد ورودی الزامی با همان نام می‌گیرد.'
                : 'هر ردیف نود خروجی یک سوکت دریافت و یک سوکت ارسال متناظر دارد؛ بدون سیم ادامه همان‌جا پایان مسیر است و با سیم ادامه، نتیجه هم نمایش داده می‌شود و هم بدون تغییر عبور می‌کند.'}
            </div>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-slate-600">نام نود</span>
              <input
                type="text"
                value={node.label ?? ''}
                maxLength={120}
                disabled={disabled}
                onChange={(e) => onChange({ ...node, label: e.target.value })}
                placeholder={node.kind === 'input' ? 'ورودی' : 'خروجی'}
                className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-60"
              />
            </label>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">پورت‌ها</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={addPort}
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                >
                  + افزودن پورت
                </button>
              </div>
              {ports.length === 0 ? (
                <div className="rounded border border-dashed border-slate-300 p-2 text-xs text-slate-500">
                  پورتی ندارد؛ برای تعریف ورودی/خروجی حداقل یک پورت اضافه کنید.
                </div>
              ) : (
                <div className="space-y-2">
                  {ports.map((port, index) => (
                    <div
                      key={port.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                    >
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span>پورت {index + 1}</span>
                        <bdi dir="ltr" className="font-mono text-slate-400">
                          {port.id}
                        </bdi>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => removePort(port.id)}
                          className="ms-auto rounded px-1.5 text-red-700 hover:bg-red-50 disabled:opacity-50"
                          title="حذف پورت"
                        >
                          حذف پورت
                        </button>
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="flex min-w-28 flex-1 flex-col gap-1 text-[11px]">
                          <span className="text-slate-600">نام پورت</span>
                          <input
                            type="text"
                            value={port.label}
                            maxLength={120}
                            disabled={disabled}
                            onChange={(e) => updatePort(port.id, { label: e.target.value })}
                            className="rounded border border-slate-300 px-2 py-1 text-sm disabled:opacity-60"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px]">
                          <span className="text-slate-600">نوع داده</span>
                          <select
                            value={port.type}
                            disabled={disabled}
                            onChange={(e) =>
                              updatePort(port.id, {
                                type: e.target.value as PipelinePort['type'],
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-sm disabled:opacity-60"
                          >
                            {PORT_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {typeLabel(t)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[11px] text-slate-500">
                چند پورت هم‌نوع مجاز است. تغییر نام اتصال‌ها را حفظ می‌کند؛ اگر تغییر نوع یا حذف
                پورت سیمی را ناسازگار کند، پیش از حذف آن تأیید گرفته می‌شود.
              </p>
            </div>
          </>
        ) : (
          <>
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
                انتخاب می‌شود. برای تنظیم مستقل مدل و تمام پارامترهای هسته، یک هسته مشخص انتخاب
                کنید.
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
  if (isEndpointKind(node.kind)) return {};
  const engine = node.engine_id
    ? (engines.find((e) => e.id === node.engine_id) ?? null)
    : null;
  return engine ? cleanDefaultsParams(engine, node.params ?? {}) : { ...(node.params ?? {}) };
}
