import { useCallback, useEffect, useState } from 'react';
import {
  artifactContentUrl,
  deleteArtifact,
  getArtifact,
  getArtifactChain,
  getArtifactTargets,
  listArtifacts,
  sendArtifact,
} from '../api/artifacts';
import { listEngines } from '../api/engines';
import type {
  ArtifactDetail,
  ArtifactKind,
  ArtifactSummary,
  ArtifactTarget,
  EngineDescriptor,
} from '../types/api';

const KIND_LABELS: Record<ArtifactKind, string> = {
  audio: 'صدا',
  text: 'متن',
  image: 'تصویر',
  pdf: 'PDF',
};

const KIND_BADGE: Record<ArtifactKind, string> = {
  audio: 'bg-sky-100 text-sky-800',
  text: 'bg-emerald-100 text-emerald-800',
  image: 'bg-violet-100 text-violet-800',
  pdf: 'bg-rose-100 text-rose-800',
};

const FILTERS: { value: ArtifactKind | 'all'; label: string }[] = [
  { value: 'all', label: 'همه' },
  { value: 'audio', label: 'صدا' },
  { value: 'text', label: 'متن' },
  { value: 'image', label: 'تصویر' },
  { value: 'pdf', label: 'PDF' },
];

const PAGE_SIZE = 50;

function formatBytes(n: number | null): string {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(epoch: number): string {
  try {
    return new Date(epoch * 1000).toLocaleString('fa-IR');
  } catch {
    return String(epoch);
  }
}

export default function LibraryPage() {
  const [kind, setKind] = useState<ArtifactKind | 'all'>('all');
  const [items, setItems] = useState<ArtifactSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArtifactDetail | null>(null);
  const [chain, setChain] = useState<ArtifactSummary[]>([]);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [engines, setEngines] = useState<EngineDescriptor[]>([]);
  const [targets, setTargets] = useState<ArtifactTarget[] | null>(null);
  const [targetEngineId, setTargetEngineId] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [sendMessage, setSendMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(
    async (forKind: ArtifactKind | 'all', forOffset: number): Promise<void> => {
      setLoading(true);
      setError(null);
      try {
        const res = await listArtifacts({
          kind: forKind === 'all' ? undefined : forKind,
          limit: PAGE_SIZE,
          offset: forOffset,
        });
        setItems(res.artifacts);
        setTotal(res.total);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const refresh = useCallback(() => load(kind, offset), [load, kind, offset]);

  useEffect(() => {
    let cancelled = false;
    listArtifacts({
      kind: kind === 'all' ? undefined : kind,
      limit: PAGE_SIZE,
      offset,
    })
      .then((res) => {
        if (cancelled) return;
        setItems(res.artifacts);
        setTotal(res.total);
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
  }, [kind, offset]);

  useEffect(() => {
    listEngines()
      .then((r) => setEngines(r.engines))
      .catch(() => setEngines([]));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    getArtifact(selectedId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e: Error) => {
        if (!cancelled) setDetailError(e.message);
      });
    getArtifactChain(selectedId)
      .then((c) => {
        if (!cancelled) setChain(c.chain);
      })
      .catch(() => {
        if (!cancelled) setChain([]);
      });
    getArtifactTargets(selectedId)
      .then((t) => {
        if (cancelled) return;
        setTargets(t.targets);
        setTargetEngineId(t.targets[0]?.id ?? '');
      })
      .catch(() => {
        if (!cancelled) setTargets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  function selectArtifact(id: string | null) {
    setSelectedId(id);
    setDetail(null);
    setChain([]);
    setTargets(null);
    setTargetEngineId('');
    setSendMessage(null);
    setDetailError(null);
  }

  async function handleDelete(a: ArtifactSummary) {
    setDeleteError(null);
    setDeletingId(a.id);
    try {
      await deleteArtifact(a.id);
      if (selectedId === a.id) selectArtifact(null);
      await refresh();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSend() {
    if (!detail || !targetEngineId) return;
    setSending(true);
    setSendMessage(null);
    try {
      const eng = engines.find((e) => e.id === targetEngineId);
      const params: Record<string, unknown> = {};
      for (const [k, schema] of Object.entries(eng?.params ?? {})) {
        if (schema.default !== undefined) params[k] = schema.default;
      }
      const job = await sendArtifact(detail.id, {
        engine_id: targetEngineId,
        model_id: eng?.default_model ?? null,
        params,
      });
      setSendMessage({
        ok: true,
        text: `کار ${job.id.slice(0, 8)} برای هسته ${targetEngineId} ساخته شد (وضعیت: ${job.status}).`,
      });
    } catch (e) {
      setSendMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  }

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="min-h-screen p-6" dir="rtl">
      <header className="mb-6 flex items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-bold">کتابخانه</h1>
          <p className="text-sm text-slate-600">
            خروجی‌های ذخیره‌شده بخش‌ها؛ هر خروجی یک Artifact است که می‌توان آن را پخش، دریافت، ارسال یا حذف کرد.
          </p>
        </div>
        <a href="/" className="text-sm text-blue-700 underline">
          بازگشت به خانه
        </a>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => {
              setKind(f.value);
              setOffset(0);
            }}
            className={`rounded-full border px-3 py-1 text-sm ${
              kind === f.value
                ? 'border-slate-800 bg-slate-800 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="ms-auto text-sm text-slate-500">مجموع: {total}</span>
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت کتابخانه: {error}
        </div>
      )}
      {deleteError && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در حذف: {deleteError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="lg:col-span-3">
          {loading && items.length === 0 ? (
            <p className="text-slate-600">در حال بارگذاری…</p>
          ) : items.length === 0 ? (
            <p className="text-slate-600">هنوز خروجی‌ای ذخیره نشده است.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((a) => (
                <li
                  key={a.id}
                  className={`rounded-lg border bg-white p-3 shadow-sm ${
                    selectedId === a.id ? 'border-slate-800 ring-1 ring-slate-800' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${KIND_BADGE[a.kind]}`}>
                      {KIND_LABELS[a.kind]}
                    </span>
                    <span className="font-mono text-xs text-slate-500" dir="ltr">
                      {a.id.slice(0, 8)}
                    </span>
                    <span className="text-sm text-slate-700">
                      هسته: <span className="font-mono">{a.engine_id ?? '—'}</span>
                    </span>
                    <span className="text-xs text-slate-500">{formatDate(a.created_at)}</span>
                    {a.size_bytes !== null && (
                      <span className="text-xs text-slate-500">{formatBytes(a.size_bytes)}</span>
                    )}
                    {!a.valid && (
                      <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-700">
                        فایل موجود نیست
                      </span>
                    )}
                    {a.parent_id && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        مشتق از <span className="font-mono">{a.parent_id.slice(0, 8)}</span>
                      </span>
                    )}
                    <span className="ms-auto flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => selectArtifact(a.id)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600"
                      >
                        جزئیات
                      </button>
                      <a
                        href={artifactContentUrl(a.id, true)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600"
                      >
                        دریافت
                      </a>
                      <button
                        type="button"
                        disabled={deletingId === a.id}
                        onClick={() => void handleDelete(a)}
                        className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:border-red-600 disabled:opacity-50"
                      >
                        {deletingId === a.id ? 'در حال حذف…' : 'حذف'}
                      </button>
                    </span>
                  </div>
                  {a.text_preview && (
                    <p className="mt-2 line-clamp-2 text-sm text-slate-800" dir="auto">
                      {a.text_preview}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {pages > 1 && (
            <div className="mt-4 flex items-center gap-3 text-sm">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40"
              >
                قبلی
              </button>
              <span>
                صفحه {page} از {pages}
              </span>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40"
              >
                بعدی
              </button>
            </div>
          )}
        </section>

        <section className="lg:col-span-2">
          {!selectedId ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              برای دیدن جزئیات، پخش و «ارسال به…» یک خروجی را انتخاب کنید.
            </div>
          ) : detailError ? (
            <div className="rounded border border-red-300 bg-red-50 p-3 text-red-700">
              {detailError}
            </div>
          ) : !detail ? (
            <p className="text-slate-600">در حال دریافت جزئیات…</p>
          ) : (
            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <h2 className="text-lg font-semibold">جزئیات خروجی</h2>
                <p className="font-mono text-xs text-slate-500" dir="ltr">
                  {detail.id}
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-slate-500">نوع</dt>
                <dd>{KIND_LABELS[detail.kind]}</dd>
                <dt className="text-slate-500">هسته</dt>
                <dd className="font-mono">{detail.engine_id ?? '—'}</dd>
                <dt className="text-slate-500">مدل</dt>
                <dd className="font-mono">{String(detail.meta.model_id ?? '—')}</dd>
                <dt className="text-slate-500">زمان</dt>
                <dd>{formatDate(detail.created_at)}</dd>
                <dt className="text-slate-500">حجم</dt>
                <dd>{formatBytes(detail.size_bytes)}</dd>
                <dt className="text-slate-500">MIME</dt>
                <dd className="font-mono text-xs" dir="ltr">
                  {detail.mime ?? '—'}
                </dd>
                <dt className="text-slate-500">وضعیت فایل</dt>
                <dd>{detail.valid ? 'معتبر' : 'فایل موجود نیست'}</dd>
              </dl>

              {detail.kind === 'audio' && detail.valid && (
                <div>
                  <audio
                    controls
                    preload="metadata"
                    src={artifactContentUrl(detail.id)}
                    className="w-full"
                  />
                </div>
              )}
              {detail.kind === 'image' && detail.valid && (
                <img
                  src={artifactContentUrl(detail.id)}
                  alt="خروجی تصویری"
                  className="max-h-80 w-full rounded border border-slate-200 object-contain"
                />
              )}
              {detail.kind === 'pdf' && detail.valid && (
                <a
                  href={artifactContentUrl(detail.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-blue-700 underline"
                >
                  باز کردن PDF
                </a>
              )}
              {detail.kind === 'text' && (
                <div>
                  <div className="mb-1 text-sm text-slate-500">متن خروجی</div>
                  <pre
                    dir="auto"
                    className="max-h-80 overflow-auto whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 text-sm"
                  >
                    {detail.text ?? ''}
                  </pre>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <a
                  href={artifactContentUrl(detail.id, true)}
                  className="rounded border border-slate-300 px-3 py-1 text-sm hover:border-slate-600"
                >
                  دریافت فایل
                </a>
                <button
                  type="button"
                  disabled={deletingId === detail.id}
                  onClick={() => void handleDelete(detail)}
                  className="rounded border border-red-300 px-3 py-1 text-sm text-red-700 hover:border-red-600 disabled:opacity-50"
                >
                  حذف
                </button>
              </div>

              <div>
                <h3 className="mb-1 text-sm font-semibold">زنجیره parent</h3>
                {chain.length === 0 ? (
                  <p className="text-sm text-slate-500">زنجیره‌ای ثبت نشده است.</p>
                ) : (
                  <ol className="space-y-1 text-sm">
                    {chain.map((c, i) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <span className="text-slate-400">{i + 1}.</span>
                        <button
                          type="button"
                          onClick={() => selectArtifact(c.id)}
                          className={`rounded px-2 py-0.5 text-xs ${KIND_BADGE[c.kind]} ${
                            c.id === detail.id ? 'ring-2 ring-slate-800' : ''
                          }`}
                        >
                          {KIND_LABELS[c.kind]}{' '}
                          <span className="font-mono" dir="ltr">
                            {c.id.slice(0, 8)}
                          </span>
                        </button>
                        <span className="text-slate-500">{c.engine_id ?? '—'}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {detail.children.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-xs text-slate-500">فرزندان:</div>
                    <div className="flex flex-wrap gap-1">
                      {detail.children.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => selectArtifact(c.id)}
                          className={`rounded px-2 py-0.5 text-xs ${KIND_BADGE[c.kind]}`}
                        >
                          {KIND_LABELS[c.kind]}{' '}
                          <span className="font-mono" dir="ltr">
                            {c.id.slice(0, 8)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200 pt-3">
                <h3 className="mb-2 text-sm font-semibold">ارسال به…</h3>
                {targets === null ? (
                  <p className="text-sm text-slate-500">در حال بررسی مقصدها…</p>
                ) : targets.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    هسته مناسبی برای این نوع خروجی نصب نیست.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={targetEngineId}
                      onChange={(e) => setTargetEngineId(e.target.value)}
                      className="rounded border border-slate-300 px-2 py-1 text-sm"
                    >
                      {targets.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.id} ({t.kind})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={sending || !targetEngineId}
                      onClick={() => void handleSend()}
                      className="rounded bg-slate-800 px-3 py-1 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      {sending ? 'در حال ارسال…' : 'ارسال به هسته'}
                    </button>
                  </div>
                )}
                {sendMessage && (
                  <div
                    className={`mt-2 rounded p-2 text-sm ${
                      sendMessage.ok
                        ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border border-red-300 bg-red-50 text-red-700'
                    }`}
                  >
                    {sendMessage.text}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
