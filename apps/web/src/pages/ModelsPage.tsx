import { useCallback, useEffect, useRef, useState } from 'react';
import {
  downloadModel,
  importModel,
  importModelUpload,
  importModelZip,
  importModelZipUpload,
  listModels,
} from '../api/models';
import Layout from '../components/Layout';
import type { ModelFileStatus, ModelStatus } from '../types/api';

function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function statusBadge(m: ModelStatus): { label: string; cls: string } {
  if (m.complete) return { label: 'نصب و تأییدشده', cls: 'bg-emerald-100 text-emerald-800' };
  if (m.active)
    return { label: 'در حال دانلود', cls: 'bg-sky-100 text-sky-800' };
  if (m.state.state === 'error')
    return { label: 'خطا', cls: 'bg-red-100 text-red-700' };
  if (m.state.state === 'partial')
    return { label: 'ناقص (همه فایل‌ها نصب نشده)', cls: 'bg-amber-100 text-amber-800' };
  if (m.installed) return { label: 'فایل‌ها هست ولی تأیید نشد', cls: 'bg-amber-100 text-amber-800' };
  const partial = m.files.reduce((s, f) => s + f.partial_bytes, 0);
  if (partial > 0) return { label: 'ناقص (قابل ادامه)', cls: 'bg-amber-100 text-amber-800' };
  return { label: 'نصب نشده', cls: 'bg-slate-100 text-slate-700' };
}

function fileBadge(f: ModelFileStatus): { label: string; cls: string } {
  if (f.verified) return { label: 'تأییدشده', cls: 'text-emerald-700' };
  if (f.present) return { label: 'نامعتبر', cls: 'text-red-700' };
  if (f.partial_bytes > 0)
    return { label: `ناقص (${formatBytes(f.partial_bytes)})`, cls: 'text-amber-700' };
  return { label: 'موجود نیست', cls: 'text-slate-500' };
}

export default function ModelsPage() {
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [pathInputs, setPathInputs] = useState<Record<string, string>>({});
  const [zipPathInputs, setZipPathInputs] = useState<Record<string, string>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const zipInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const refresh = useCallback(async () => {
    try {
      const res = await listModels();
      setModels(res.models);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listModels()
      .then((res) => {
        if (cancelled) return;
        setModels(res.models);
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

  // poll while a download is active
  const anyActive = models.some((m) => m.active);
  useEffect(() => {
    if (!anyActive) return;
    const id = window.setInterval(() => {
      void refresh();
    }, 700);
    return () => window.clearInterval(id);
  }, [anyActive, refresh]);

  function setMessage(key: string, ok: boolean, text: string) {
    setMessages((prev) => ({ ...prev, [key]: { ok, text } }));
  }

  async function handleDownload(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    setBusy(key);
    try {
      await downloadModel(m.engine_id, m.model_id);
      setMessage(key, true, 'دانلود در پس‌زمینه شروع شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleImportPath(m: ModelStatus, f: ModelFileStatus) {
    const key = `${m.engine_id}/${m.model_id}/${f.name}`;
    const source = (pathInputs[key] ?? '').trim();
    if (!source) {
      setMessage(key, false, 'مسیر فایل محلی را وارد کنید.');
      return;
    }
    setBusy(key);
    try {
      await importModel(m.engine_id, m.model_id, f.name, source);
      setMessage(key, true, 'فایل وارد شد و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleUpload(m: ModelStatus, f: ModelFileStatus) {
    const key = `${m.engine_id}/${m.model_id}/${f.name}`;
    const input = fileInputs.current[key];
    const file = input?.files?.[0];
    if (!file) {
      setMessage(key, false, 'ابتدا فایل را انتخاب کنید.');
      return;
    }
    setBusy(key);
    try {
      await importModelUpload(m.engine_id, m.model_id, file, f.name);
      setMessage(key, true, 'فایل آپلود، وارد و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleZipPath(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    const source = (zipPathInputs[key] ?? '').trim();
    if (!source) {
      setMessage(`zip:${key}`, false, 'مسیر فایل zip را وارد کنید.');
      return;
    }
    setBusy(`zip:${key}`);
    try {
      await importModelZip(m.engine_id, m.model_id, source);
      setMessage(`zip:${key}`, true, 'بسته مدل نصب و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(`zip:${key}`, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleZipUpload(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    const input = zipInputs.current[key];
    const file = input?.files?.[0];
    if (!file) {
      setMessage(`zip:${key}`, false, 'ابتدا فایل zip را انتخاب کنید.');
      return;
    }
    setBusy(`zip:${key}`);
    try {
      await importModelZipUpload(m.engine_id, m.model_id, file);
      setMessage(`zip:${key}`, true, 'بسته مدل آپلود، نصب و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(`zip:${key}`, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Layout
      title="مدل‌ها"
      subtitle="وضعیت مدل‌های هر هسته، دانلود با ادامه (resume) و بررسی SHA-256، و ورود از فایل محلی. دانلود فقط با کلیک شما شروع می‌شود."
      currentPath="/models"
    >

      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت فهرست مدل‌ها: {error}
        </div>
      )}
      {loading ? (
        <p className="text-slate-600">در حال بارگذاری…</p>
      ) : models.length === 0 ? (
        <p className="text-slate-600">هیچ هسته‌ای مدل اعلام نکرده است.</p>
      ) : (
        <div className="space-y-6">
          {models.map((m) => {
            const badge = statusBadge(m);
            const modelKey = `${m.engine_id}/${m.model_id}`;
            const partial = m.files.reduce((s, f) => s + f.partial_bytes, 0);
            return (
              <section
                key={modelKey}
                className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-semibold">
                    {m.name ?? m.model_id}{' '}
                    <span className="font-mono text-sm text-slate-500" dir="ltr">
                      {m.engine_id}/{m.model_id}
                    </span>
                  </h2>
                  {m.default && (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-white">
                      پیش‌فرض
                    </span>
                  )}
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${badge.cls}`}>
                    {badge.label}
                  </span>
                  {m.kind && <span className="text-xs text-slate-500">بخش: {m.kind}</span>}
                  <span className="text-xs text-slate-500">
                    حجم کل: {formatBytes(m.total_bytes)}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="inline text-slate-500">لایسنس: </dt>
                    <dd className="inline">{m.license ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="inline text-slate-500">استفاده تجاری: </dt>
                    <dd className="inline">
                      {m.commercial_use === null
                        ? '—'
                        : m.commercial_use
                          ? 'آزاد'
                          : 'غیرتجاری'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="inline text-slate-500">مسیر ذخیره: </dt>
                    <dd className="inline font-mono text-xs" dir="ltr">
                      {m.dir}
                    </dd>
                  </div>
                </dl>

                {m.commercial_use === false && (
                  <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                    هشدار لایسنس: این مدل برای استفاده غیرتجاری است ({m.license ?? 'لایسنس نامشخص'}).
                  </div>
                )}

                {m.state.state === 'error' && m.state.error && (
                  <div className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
                    آخرین خطا: {m.state.error}
                  </div>
                )}
                {m.problem && (
                  <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                    مشکل فایل‌ها: {m.problem}
                  </div>
                )}

                {m.active && (
                  <div className="mt-3">
                    <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
                      <div
                        className="h-full bg-sky-500 transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            m.total_bytes > 0 && m.state.downloaded_bytes !== null
                              ? ((m.state.downloaded_bytes ?? 0) / m.total_bytes) * 100
                              : 0,
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {formatBytes(m.state.downloaded_bytes)} از {formatBytes(m.total_bytes)}
                    </div>
                  </div>
                )}

                {partial > 0 && !m.active && (
                  <div className="mt-3 text-xs text-amber-700">
                    فایل ناقص موجود است ({formatBytes(partial)}). دانلود از همان‌جا ادامه پیدا می‌کند.
                  </div>
                )}

                <div className="mt-4">
                  <h3 className="mb-2 text-sm font-semibold">فایل‌ها</h3>
                  <div className="space-y-3">
                    {m.files.map((f) => {
                      const fkey = `${modelKey}/${f.name}`;
                      const fb = fileBadge(f);
                      const msg = messages[fkey];
                      return (
                        <div key={f.name} className="rounded border border-slate-200 p-3">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-mono" dir="ltr">
                              {f.name}
                            </span>
                            {f.gz && (
                              <span className="rounded bg-violet-100 px-1.5 py-0.5 text-xs text-violet-800">
                                gz
                              </span>
                            )}
                            <span className={`text-xs font-medium ${fb.cls}`}>{fb.label}</span>
                            <span className="text-xs text-slate-500">
                              حجم: {formatBytes(f.size ?? null)} / {formatBytes(f.expected_size)}
                            </span>
                          </div>
                          <div className="mt-1 break-all font-mono text-xs text-slate-500" dir="ltr">
                            sha256: {f.expected_sha256 ?? '—'}
                            {f.present && f.sha256 && f.sha256 !== f.expected_sha256 && (
                              <span className="text-red-700"> (فعلی: {f.sha256})</span>
                            )}
                          </div>
                          {f.problem && (
                            <div className="mt-1 text-xs text-red-700">{f.problem}</div>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              dir="ltr"
                              placeholder="/path/to/local/file"
                              value={pathInputs[fkey] ?? ''}
                              onChange={(e) =>
                                setPathInputs((p) => ({ ...p, [fkey]: e.target.value }))
                              }
                              className="min-w-56 flex-1 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                            />
                            <button
                              type="button"
                              disabled={busy === fkey}
                              onClick={() => void handleImportPath(m, f)}
                              className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                            >
                              ورود از مسیر محلی
                            </button>
                            <input
                              ref={(el) => {
                                fileInputs.current[fkey] = el;
                              }}
                              type="file"
                              className="max-w-56 text-xs"
                            />
                            <button
                              type="button"
                              disabled={busy === fkey}
                              onClick={() => void handleUpload(m, f)}
                              className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                            >
                              ورود از فایل (مرورگر)
                            </button>
                          </div>
                          {msg && (
                            <div
                              className={`mt-2 rounded p-2 text-xs ${
                                msg.ok
                                  ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                                  : 'border border-red-300 bg-red-50 text-red-700'
                              }`}
                            >
                              {msg.text}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
                  <h3 className="mb-2 text-sm font-semibold">نصب model pack (فایل zip)</h3>
                  <p className="mb-2 text-xs text-slate-500">
                    فایل zip باید همه فایل‌های manifest این مدل را داشته باشد (در ریشه یا زیر یک
                    پوشه). هر فایل قبل از ذخیره با size و sha256 بررسی می‌شود.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="/path/to/model-pack.zip"
                      value={zipPathInputs[modelKey] ?? ''}
                      onChange={(e) =>
                        setZipPathInputs((p) => ({ ...p, [modelKey]: e.target.value }))
                      }
                      className="min-w-56 flex-1 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy === `zip:${modelKey}`}
                      onClick={() => void handleZipPath(m)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                    >
                      نصب از مسیر zip
                    </button>
                    <input
                      ref={(el) => {
                        zipInputs.current[modelKey] = el;
                      }}
                      type="file"
                      accept=".zip,application/zip"
                      className="max-w-56 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy === `zip:${modelKey}`}
                      onClick={() => void handleZipUpload(m)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                    >
                      نصب از فایل zip (مرورگر)
                    </button>
                  </div>
                  {messages[`zip:${modelKey}`] && (
                    <div
                      className={`mt-2 rounded p-2 text-xs ${
                        messages[`zip:${modelKey}`].ok
                          ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border border-red-300 bg-red-50 text-red-700'
                      }`}
                    >
                      {messages[`zip:${modelKey}`].text}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy === modelKey || m.active || m.complete}
                    onClick={() => void handleDownload(m)}
                    className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {m.active
                      ? 'در حال دانلود…'
                      : m.complete
                        ? 'دانلود شده است'
                        : partial > 0
                          ? 'ادامه دانلود'
                          : 'دانلود مدل'}
                  </button>
                  {m.complete && (
                    <span className="text-sm text-emerald-700">
                      مدل آماده استفاده در بخش‌های پردازش است.
                    </span>
                  )}
                  {messages[modelKey] && (
                    <span
                      className={`text-sm ${
                        messages[modelKey].ok ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {messages[modelKey].text}
                    </span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Layout>
  );
}
