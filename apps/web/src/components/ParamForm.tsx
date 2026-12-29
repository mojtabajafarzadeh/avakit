// Parameter form generated purely from the manifest `params` schema (PLAN §3.1).
// Specialized params (`advanced: true`) are grouped under a collapsed "تنظیمات بیشتر" section.
import type { ParamSchema } from '../types/api';
import { paramLabel } from '../lib/params';

export interface ParamFormProps {
  schema: Record<string, ParamSchema>;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  disabled?: boolean;
  /** File names of the selected model (for params with `choices_from: model_files`). */
  modelFiles?: string[];
  /** Prefix for generated element ids; useful when several forms share one page. */
  idPrefix?: string;
}

interface ParamFieldProps {
  paramKey: string;
  schema: ParamSchema;
  value: unknown;
  disabled?: boolean;
  modelFiles?: string[];
  idPrefix?: string;
  onChange: (value: unknown) => void;
}

function fileChoices(s: ParamSchema, modelFiles: string[] | undefined): string[] {
  const cf = s.choices_from;
  if (!cf || cf.from !== 'model_files' || !modelFiles) return [];
  const prefix = cf.prefix ?? '';
  const suffix = cf.suffix ?? '';
  const out = new Set<string>();
  for (const name of modelFiles) {
    if (!name.startsWith(prefix) || !name.endsWith(suffix)) continue;
    const value = name.slice(prefix.length, suffix ? name.length - suffix.length : undefined);
    if (value && !value.includes('/')) out.add(value);
  }
  return Array.from(out).sort();
}

function ParamField({
  paramKey,
  schema: s,
  value,
  disabled,
  modelFiles,
  idPrefix,
  onChange,
}: ParamFieldProps) {
  const id = `${idPrefix ?? 'param-'}${paramKey}`;
  const label = paramLabel(paramKey, s);
  const hint = s.description && s.description !== label ? s.description : null;
  const hintEl = hint ? (
    <span className="text-xs leading-5 text-slate-500">{hint}</span>
  ) : null;

  if (s.type === 'boolean') {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <label className="flex items-center gap-2">
          <input
            id={id}
            type="checkbox"
            disabled={disabled}
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="h-4 w-4 disabled:opacity-60"
          />
          <span>{label}</span>
        </label>
        {hintEl}
      </div>
    );
  }
  if (s.type === 'enum') {
    const options = (s.options ?? []).map((o) => String(o));
    return (
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-slate-600">{label}</span>
        <select
          id={id}
          disabled={disabled}
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm disabled:opacity-60"
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {s.option_labels?.[o] ?? o}
            </option>
          ))}
        </select>
        {hintEl}
      </label>
    );
  }
  if (s.type === 'integer' || s.type === 'number') {
    return (
      <label className="flex flex-col gap-1 text-sm">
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
              onChange('');
              return;
            }
            const n = Number(raw);
            if (Number.isNaN(n)) return;
            onChange(s.type === 'integer' ? Math.trunc(n) : n);
          }}
          className="rounded border border-slate-300 px-2 py-1.5 font-mono text-sm disabled:opacity-60"
        />
        {hintEl}
      </label>
    );
  }
  const choices = fileChoices(s, modelFiles);
  const listId = `${id}-choices`;
  const fullWidth = s.multiline ? 'sm:col-span-2 lg:col-span-3' : '';
  return (
    <div className={`flex flex-col gap-1 text-sm ${fullWidth}`}>
      <label className="flex flex-col gap-1">
        <span className="text-slate-600">{label}</span>
        {s.multiline ? (
          <textarea
            id={id}
            dir="auto"
            rows={4}
            disabled={disabled}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm leading-6 disabled:opacity-60"
          />
        ) : (
          <input
            id={id}
            dir={s.secret ? 'ltr' : 'auto'}
            type={s.secret ? 'password' : 'text'}
            autoComplete={s.secret ? 'off' : undefined}
            list={!s.secret && choices.length > 0 ? listId : undefined}
            disabled={disabled}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className={`rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-60 ${
              s.secret ? 'font-mono' : ''
            }`}
          />
        )}
      </label>
      {!s.secret && !s.multiline && choices.length > 0 && (
        <>
          <datalist id={listId}>
            {choices.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <div className="flex max-h-24 flex-wrap gap-1 overflow-auto">
            {choices.map((c) => (
              <button
                key={c}
                type="button"
                disabled={disabled}
                onClick={() => onChange(c)}
                className={`rounded border px-1.5 py-0.5 font-mono text-xs disabled:opacity-60 ${
                  String(value ?? '') === c
                    ? 'border-slate-700 bg-slate-800 text-white'
                    : 'border-slate-300 text-slate-600 hover:border-slate-500'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </>
      )}
      {hintEl}
    </div>
  );
}

export default function ParamForm({
  schema,
  values,
  onChange,
  disabled,
  modelFiles,
  idPrefix,
}: ParamFormProps) {
  const entries = Object.entries(schema);
  if (entries.length === 0) return null;

  const basic = entries.filter(([, s]) => !s.advanced);
  const advanced = entries.filter(([, s]) => Boolean(s.advanced));

  function set(key: string, value: unknown) {
    onChange({ ...values, [key]: value });
  }

  function renderEntry([key, s]: [string, ParamSchema]) {
    return (
      <ParamField
        key={key}
        paramKey={key}
        schema={s}
        value={values[key] ?? s.default}
        disabled={disabled}
        modelFiles={modelFiles}
        idPrefix={idPrefix}
        onChange={(v) => set(key, v)}
      />
    );
  }

  return (
    <div className="space-y-3">
      {basic.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{basic.map(renderEntry)}</div>
      )}
      {advanced.length > 0 && (
        <details className="rounded border border-slate-200 bg-slate-50">
          <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-slate-700">
            تنظیمات بیشتر
            <span className="ms-2 text-xs font-normal text-slate-400">
              ({advanced.length} مورد تخصصی)
            </span>
          </summary>
          <div className="grid gap-3 border-t border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-3">
            {advanced.map(renderEntry)}
          </div>
        </details>
      )}
    </div>
  );
}
