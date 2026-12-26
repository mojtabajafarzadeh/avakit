// Engine + model picker built from the engine manifests (no hardcoded engine names).
import type { EngineDescriptor } from '../types/api';
import { USAGE_LABELS, usageType } from '../lib/format';

export interface EngineSelectProps {
  engines: EngineDescriptor[];
  engineId: string;
  modelId: string;
  onEngineChange: (id: string) => void;
  onModelChange: (id: string) => void;
  disabled?: boolean;
  modelInstalled?: (engineId: string, modelId: string) => boolean | null;
}

export default function EngineSelect({
  engines,
  engineId,
  modelId,
  onEngineChange,
  onModelChange,
  disabled,
  modelInstalled,
}: EngineSelectProps) {
  const engine = engines.find((e) => e.id === engineId) ?? null;
  const models = engine?.models ?? [];

  return (
    <div className="flex flex-wrap items-end gap-4">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-slate-600">هسته</span>
        <select
          dir="ltr"
          disabled={disabled}
          value={engineId}
          onChange={(e) => onEngineChange(e.target.value)}
          className="min-w-48 rounded border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm disabled:opacity-60"
        >
          {engines.length === 0 && <option value="">— هسته‌ای نصب نیست —</option>}
          {engines.map((e) => (
            <option key={e.id} value={e.id}>
              {e.id} v{e.version}
            </option>
          ))}
        </select>
      </label>
      {engine && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-slate-600">مدل</span>
          <select
            dir="ltr"
            disabled={disabled || models.length === 0}
            value={modelId}
            onChange={(e) => onModelChange(e.target.value)}
            className="min-w-56 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-60"
          >
            {models.length === 0 && <option value="">— بدون مدل —</option>}
            {models.map((m) => {
              const installed = modelInstalled ? modelInstalled(engine.id, m.id) : null;
              return (
                <option key={m.id} value={m.id}>
                  {m.id}
                  {m.default ? ' (پیش‌فرض)' : ''}
                  {installed === true ? ' ✓' : installed === false ? ' (نصب نشده)' : ''}
                  {` — ${USAGE_LABELS[usageType(m.commercial_use)]}`}
                </option>
              );
            })}
          </select>
        </label>
      )}
    </div>
  );
}
