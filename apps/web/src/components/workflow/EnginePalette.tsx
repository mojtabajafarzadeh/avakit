// Searchable palette for adding engine nodes or automatic (kind-only) nodes to the workflow.
import { useMemo, useState } from 'react';
import { kindLabel } from '../../lib/format';
import { KINDS } from '../../lib/workflow';
import type { EngineDescriptor } from '../../types/api';

export interface EnginePaletteProps {
  engines: EngineDescriptor[];
  onAdd: (kind: EngineDescriptor['kind'], engineId: string | null) => void;
  disabled?: boolean;
  limitReached?: boolean;
}

export default function EnginePalette({
  engines,
  onAdd,
  disabled,
  limitReached,
}: EnginePaletteProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const filteredEngines = useMemo(() => {
    if (!q) return engines;
    return engines.filter(
      (e) =>
        e.id.toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q) ||
        kindLabel(e.kind).toLowerCase().includes(q) ||
        e.accepts.some((a) => a.type.toLowerCase().includes(q)),
    );
  }, [engines, q]);

  const filteredKinds = useMemo(() => {
    if (!q) return KINDS;
    return KINDS.filter(
      (k) => k.toLowerCase().includes(q) || kindLabel(k).toLowerCase().includes(q),
    );
  }, [q]);

  return (
    <div
      dir="rtl"
      className="absolute top-3 z-20 w-72 max-w-[calc(100%-1.5rem)]"
      style={{ insetInlineStart: 12 }}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium shadow-sm hover:border-slate-500 disabled:opacity-50"
      >
        {open ? 'بستن پالت' : '+ افزودن نود'}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجوی هسته، نوع یا ورودی…"
            className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
          />
          <div className="mt-2 max-h-80 space-y-3 overflow-auto">
            {limitReached && (
              <p className="rounded border border-amber-300 bg-amber-50 p-1.5 text-[11px] text-amber-900">
                حداکثر ۱۰ نود در هر ورک‌فلو مجاز است.
              </p>
            )}
            {filteredEngines.length > 0 && (
              <div>
                <div className="mb-1 px-1 text-[11px] font-semibold text-slate-500">هسته‌ها</div>
                <div className="space-y-1">
                  {filteredEngines.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      disabled={disabled || limitReached}
                      onClick={() => {
                        onAdd(e.kind, e.id);
                        setOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded border border-slate-200 px-2 py-1.5 text-start text-sm hover:border-sky-500 hover:bg-sky-50 disabled:opacity-50"
                    >
                      <span className="font-mono text-xs" dir="ltr">
                        {e.id}
                      </span>
                      <span className="text-xs text-slate-500">{kindLabel(e.kind)}</span>
                      <span className="ms-auto text-[10px] text-slate-400">
                        {e.accepts.map((a) => a.type).join('، ') || '—'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {filteredKinds.length > 0 && (
              <div>
                <div className="mb-1 px-1 text-[11px] font-semibold text-slate-500">
                  نود خودکار (انتخاب هسته در زمان اجرا)
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {filteredKinds.map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={disabled || limitReached}
                      onClick={() => {
                        onAdd(k, null);
                        setOpen(false);
                      }}
                      className="rounded border border-slate-200 px-2 py-1.5 text-start text-xs hover:border-slate-500 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <span className="block font-medium">{kindLabel(k)}</span>
                      <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                        {k}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {filteredEngines.length === 0 && filteredKinds.length === 0 && (
              <p className="p-2 text-xs text-slate-500">موردی با این جست‌وجو پیدا نشد.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
