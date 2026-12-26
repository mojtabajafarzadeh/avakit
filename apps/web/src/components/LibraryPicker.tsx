// «دریافت از Library»: pick an existing Artifact as the input of a section page.
import { useState } from 'react';
import { listArtifacts } from '../api/artifacts';
import type { ArtifactKind, ArtifactSummary } from '../types/api';
import { ARTIFACT_KIND_BADGE, ARTIFACT_KIND_LABELS, formatBytes } from '../lib/format';

export interface LibraryPickerProps {
  kinds: ArtifactKind[];
  selected: ArtifactSummary | null;
  onSelect: (artifact: ArtifactSummary | null) => void;
  disabled?: boolean;
}

export default function LibraryPicker({
  kinds,
  selected,
  onSelect,
  disabled,
}: LibraryPickerProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ArtifactSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ArtifactKind | 'all'>(kinds[0] ?? 'all');
  // If `kinds` changes (e.g. another pipeline is selected), a filter that is no longer offered
  // falls back to the first kind this picker supports.
  const activeFilter: ArtifactKind | 'all' =
    filter === 'all' || kinds.includes(filter) ? filter : (kinds[0] ?? 'all');

  async function load(kind: ArtifactKind | 'all') {
    setLoading(true);
    setError(null);
    try {
      const res = await listArtifacts({ kind: kind === 'all' ? undefined : kind, limit: 50, offset: 0 });
      const filtered =
        kind === 'all' ? res.artifacts.filter((a) => kinds.includes(a.kind)) : res.artifacts;
      setItems(filtered);
      setTotal(kind === 'all' ? filtered.length : res.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) void load(activeFilter);
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={toggle}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600 disabled:opacity-50"
        >
          {open ? 'بستن کتابخانه' : 'دریافت از کتابخانه'}
        </button>
        {selected ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded px-2 py-0.5 text-xs ${ARTIFACT_KIND_BADGE[selected.kind]}`}>
              {ARTIFACT_KIND_LABELS[selected.kind]}
            </span>
            <span className="font-mono text-xs text-slate-500" dir="ltr">
              {selected.id.slice(0, 8)}
            </span>
            <span className="text-slate-700">
              هسته: <span className="font-mono">{selected.engine_id ?? '—'}</span>
            </span>
            {selected.size_bytes !== null && (
              <span className="text-xs text-slate-500">{formatBytes(selected.size_bytes)}</span>
            )}
            {selected.text_preview && (
              <span className="max-w-md truncate text-xs text-slate-500">{selected.text_preview}</span>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelect(null)}
              className="text-xs text-red-700 underline"
            >
              حذف انتخاب
            </button>
          </span>
        ) : (
          <span className="text-sm text-slate-500">ورودی‌ای از کتابخانه انتخاب نشده است.</span>
        )}
      </div>
      {open && (
        <div className="mt-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {kinds.length > 1 && (
              <select
                value={activeFilter}
                onChange={(e) => {
                  const k = e.target.value as ArtifactKind | 'all';
                  setFilter(k);
                  void load(k);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              >
                <option value="all">همه</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {ARTIFACT_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void load(activeFilter)}
              className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600"
            >
              تازه‌سازی
            </button>
            <span className="text-xs text-slate-500">مجموع: {total}</span>
          </div>
          {error && (
            <div className="mb-2 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
              {error}
            </div>
          )}
          {loading ? (
            <p className="text-sm text-slate-500">در حال بارگذاری…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-500">خروجی مناسبی در کتابخانه نیست.</p>
          ) : (
            <ul className="max-h-64 space-y-1 overflow-auto">
              {items.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    disabled={disabled || !a.valid}
                    onClick={() => {
                      onSelect(a);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded border px-2 py-1.5 text-start text-sm ${
                      selected?.id === a.id
                        ? 'border-slate-800 bg-slate-50'
                        : 'border-slate-200 hover:border-slate-400'
                    } disabled:opacity-50`}
                  >
                    <span className={`rounded px-1.5 py-0.5 text-xs ${ARTIFACT_KIND_BADGE[a.kind]}`}>
                      {ARTIFACT_KIND_LABELS[a.kind]}
                    </span>
                    <span className="font-mono text-xs text-slate-500" dir="ltr">
                      {a.id.slice(0, 8)}
                    </span>
                    <span className="text-xs text-slate-600">{a.engine_id ?? '—'}</span>
                    <span className="truncate text-xs text-slate-500" dir="auto">
                      {a.text_preview ?? ''}
                    </span>
                    {!a.valid && <span className="text-xs text-red-700">فایل موجود نیست</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
