// Parameter form generated purely from the manifest `params` schema (PLAN §3.1).
import type { ParamSchema } from '../types/api';
import { paramLabel } from '../lib/params';

export interface ParamFormProps {
  schema: Record<string, ParamSchema>;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  disabled?: boolean;
}

export default function ParamForm({ schema, values, onChange, disabled }: ParamFormProps) {
  const entries = Object.entries(schema);
  if (entries.length === 0) return null;

  function set(key: string, value: unknown) {
    onChange({ ...values, [key]: value });
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([key, s]) => {
        const value = values[key] ?? s.default;
        const id = `param-${key}`;
        const label = paramLabel(key, s);
        if (s.type === 'boolean') {
          return (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input
                id={id}
                type="checkbox"
                disabled={disabled}
                checked={Boolean(value)}
                onChange={(e) => set(key, e.target.checked)}
                className="h-4 w-4"
              />
              <span>{label}</span>
            </label>
          );
        }
        if (s.type === 'enum') {
          const options = (s.options ?? []).map((o) => String(o));
          return (
            <label key={key} className="flex flex-col gap-1 text-sm">
              <span className="text-slate-600">{label}</span>
              <select
                id={id}
                disabled={disabled}
                value={String(value ?? '')}
                onChange={(e) => set(key, e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm disabled:opacity-60"
              >
                {options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
          );
        }
        if (s.type === 'integer' || s.type === 'number') {
          return (
            <label key={key} className="flex flex-col gap-1 text-sm">
              <span className="text-slate-600">
                {label}
                {(s.min !== undefined || s.max !== undefined) && (
                  <span className="ms-1 text-xs text-slate-400">
                    ({s.min ?? '−∞'} تا {s.max ?? '∞'})
                  </span>
                )}
              </span>
              <input
                id={id}
                dir="ltr"
                type="number"
                disabled={disabled}
                min={s.min}
                max={s.max}
                step={s.type === 'integer' ? 1 : 'any'}
                value={value === undefined || value === null ? '' : String(value)}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    set(key, '');
                    return;
                  }
                  const n = Number(raw);
                  if (Number.isNaN(n)) return;
                  set(key, s.type === 'integer' ? Math.trunc(n) : n);
                }}
                className="rounded border border-slate-300 px-2 py-1.5 font-mono text-sm disabled:opacity-60"
              />
            </label>
          );
        }
        return (
          <label key={key} className="flex flex-col gap-1 text-sm">
            <span className="text-slate-600">{label}</span>
            <input
              id={id}
              dir="auto"
              type="text"
              disabled={disabled}
              value={String(value ?? '')}
              onChange={(e) => set(key, e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-60"
            />
          </label>
        );
      })}
    </div>
  );
}
