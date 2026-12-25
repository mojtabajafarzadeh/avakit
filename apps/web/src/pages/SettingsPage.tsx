// /settings — runtime settings (idle unload, concurrency, limits, mic prefs), system status,
// running engines, logs viewer and reset (PLAN card 17).
import { useCallback, useEffect, useState } from 'react';
import {
  getSettings,
  getSystemStatus,
  listLogs,
  readLog,
  resetSettings,
  updateSettings,
} from '../api/settings';
import Layout from '../components/Layout';
import { formatBytes, formatDate, formatDuration } from '../lib/format';
import type {
  LogContent,
  LogFile,
  SettingSpec,
  SettingsSnapshot,
  SystemStatus,
} from '../types/api';

const SETTING_LABELS: Record<string, string> = {
  idle_unload_seconds: 'unload هسته بیکار پس از (ثانیه، ۰ = غیرفعال)',
  max_concurrent_jobs: 'حداکثر کار هم‌زمان',
  max_upload_bytes: 'حداکثر حجم فایل ورودی (بایت)',
  max_audio_seconds: 'حداکثر مدت صوت (ثانیه)',
  pdf_render_dpi: 'DPI رندر PDF',
  max_pdf_pages: 'حداکثر صفحات PDF',
  preview_audio_rate: 'نرخ نمونه‌برداری پیش‌نمایش صوتی (Hz)',
  log_level: 'سطح لاگ',
  mic_device_label: 'نام دستگاه میکروفون (label مرورگر)',
  mic_sample_rate: 'نرخ نمونه‌برداری میکروفون (Hz)',
  mic_language: 'زبان میکروفون (کد زبان)',
};

const SETTING_HINTS: Record<string, string> = {
  idle_unload_seconds:
    'هسته‌ای که این مدت بیکار بماند از حافظه خارج می‌شود؛ کار بعدی آن را خودکار دوباره اجرا می‌کند. ۰ این قابلیت را خاموش می‌کند. پیش‌فرض ۳۰۰ ثانیه (۵ دقیقه).',
  max_concurrent_jobs: 'تعداد کارهایی که هم‌زمان اجرا می‌شوند؛ کارهای بیشتر در صف می‌مانند.',
  max_upload_bytes: 'سقف حجم فایلی که از مرورگر آپلود می‌شود.',
  max_audio_seconds: 'سقف مدت صوت decoded برای هر کار.',
  pdf_render_dpi: 'رزولوشن رندر صفحات PDF برای OCR (پیش‌فرض ۲۰۰).',
  max_pdf_pages: 'سقف تعداد صفحات PDF در هر کار.',
  preview_audio_rate: 'نرخ نمونه‌برداری تکه‌های صوتی که هنگام پردازش به UI فرستاده می‌شوند.',
  log_level: 'سطح لاگ برنامه (debug، info، warning، error).',
  mic_device_label: 'اگر خالی باشد اولین میکروفون انتخاب می‌شود. میکروفون‌های در دسترس در صفحه‌های STT/Denoise برگرفته از مرورگر است.',
  mic_sample_rate: 'نرخ نمونه‌برداری ضبط میکروفون در مرورگر (۸۰۰۰ تا ۴۸۰۰۰).',
  mic_language: 'زبان پیش‌فرض برای ورودی میکروفون (برای هسته‌هایی که پارامتر language دارند).',
};

export default function SettingsPage() {
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [logFiles, setLogFiles] = useState<LogFile[]>([]);
  const [logDir, setLogDir] = useState<string>('');
  const [logName, setLogName] = useState<string>('');
  const [logContent, setLogContent] = useState<LogContent | null>(null);
  const [logTail, setLogTail] = useState(200);
  const [logError, setLogError] = useState<string | null>(null);
  const [logLoading, setLogLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getSettings(), getSystemStatus()])
      .then(([snap, st]) => {
        if (cancelled) return;
        setSnapshot(snap);
        setStatus(st);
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

  // Poll system status while a running engine might idle-unload.
  useEffect(() => {
    const id = window.setInterval(() => {
      getSystemStatus()
        .then(setStatus)
        .catch(() => undefined);
      // New engine log files can appear after an engine starts; keep the list fresh.
      listLogs()
        .then((res) => {
          setLogFiles(res.files);
          setLogDir(res.dir);
        })
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      const res = await listLogs();
      setLogFiles(res.files);
      setLogDir(res.dir);
      setLogError(null);
    } catch (e) {
      setLogError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listLogs()
      .then((res) => {
        if (cancelled) return;
        setLogFiles(res.files);
        setLogDir(res.dir);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function openLog(name: string) {
    setLogName(name);
    setLogLoading(true);
    setLogError(null);
    try {
      const res = await readLog(name, logTail);
      setLogContent(res);
    } catch (e) {
      setLogError(e instanceof Error ? e.message : String(e));
      setLogContent(null);
    } finally {
      setLogLoading(false);
    }
  }

  function valueOf(key: string, spec: SettingSpec): string {
    if (key in drafts) return drafts[key];
    const v = snapshot?.values[key];
    return v === undefined ? String(spec.default) : String(v);
  }

  function isDirty(key: string, spec: SettingSpec): boolean {
    if (!(key in drafts)) return false;
    const current = snapshot?.values[key];
    const currentStr = current === undefined ? String(spec.default) : String(current);
    return drafts[key] !== currentStr;
  }

  async function handleSave() {
    if (!snapshot) return;
    const values: Record<string, unknown> = {};
    for (const [key, spec] of Object.entries(snapshot.schema)) {
      if (!isDirty(key, spec)) continue;
      const raw = drafts[key];
      if (spec.type === 'integer' || spec.type === 'number') {
        if (raw.trim() === '' || Number.isNaN(Number(raw))) {
          setMessage({ ok: false, text: `مقدار «${SETTING_LABELS[key] ?? key}» نامعتبر است.` });
          return;
        }
        values[key] = Number(raw);
      } else {
        values[key] = raw;
      }
    }
    if (Object.keys(values).length === 0) {
      setMessage({ ok: false, text: 'تغییری برای ذخیره نیست.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const snap = await updateSettings(values);
      setSnapshot(snap);
      setDrafts({});
      setMessage({ ok: true, text: `ذخیره شد: ${(snap.updated ?? Object.keys(values)).join('، ')}` });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    if (!window.confirm('همه تنظیمات به مقدارهای پیش‌فرض برگردانده شوند؟')) return;
    setSaving(true);
    setMessage(null);
    try {
      const snap = await resetSettings();
      setSnapshot(snap);
      setDrafts({});
      setMessage({ ok: true, text: 'تنظیمات به پیش‌فرض برگردانده شد.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout
      title="تنظیمات"
      subtitle="تنظیمات اجرایی سرور محلی، وضعیت سیستم، هسته‌های در حال اجرا و لاگ‌ها."
      currentPath="/settings"
    >
      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت تنظیمات: {error}
        </div>
      )}
      {loading || !snapshot ? (
        <p className="text-slate-600">در حال بارگذاری…</p>
      ) : (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-base font-semibold">تنظیمات اجرایی</h2>
            <div className="space-y-4">
              {Object.entries(snapshot.schema).map(([key, spec]) => (
                <div key={key} className="grid gap-1 sm:grid-cols-3 sm:items-start sm:gap-4">
                  <label htmlFor={`set-${key}`} className="text-sm font-medium text-slate-700">
                    {SETTING_LABELS[key] ?? key}
                    <div className="font-mono text-xs text-slate-400" dir="ltr">
                      {key}
                    </div>
                  </label>
                  <div>
                    <input
                      id={`set-${key}`}
                      dir={spec.type === 'string' ? 'auto' : 'ltr'}
                      type={spec.type === 'integer' || spec.type === 'number' ? 'number' : 'text'}
                      min={spec.min}
                      max={spec.max}
                      step={spec.type === 'integer' ? 1 : 'any'}
                      value={valueOf(key, spec)}
                      onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                      className={`w-full rounded border px-2 py-1.5 font-mono text-sm ${
                        isDirty(key, spec) ? 'border-amber-500 bg-amber-50' : 'border-slate-300'
                      }`}
                    />
                    <div className="mt-1 text-xs text-slate-500">
                      پیش‌فرض: <span className="font-mono">{String(spec.default)}</span>
                      {spec.min !== undefined || spec.max !== undefined ? (
                        <>
                          {' '}
                          · محدوده:{' '}
                          <span className="font-mono">
                            {spec.min ?? '−∞'}..{spec.max ?? '∞'}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">{SETTING_HINTS[key] ?? ''}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {saving ? 'در حال ذخیره…' : 'ذخیره تغییرات'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDrafts({});
                  setMessage(null);
                }}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50"
              >
                لغو تغییرات
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleReset()}
                className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:border-red-600 disabled:opacity-50"
              >
                بازگرداندن همه به پیش‌فرض
              </button>
              {message && (
                <span className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                  {message.text}
                </span>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-base font-semibold">وضعیت سیستم</h2>
            <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-slate-500">PID سرور</dt>
                <dd className="font-mono">{status?.pid ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">نشانی</dt>
                <dd className="font-mono" dir="ltr">
                  {snapshot.host}:{snapshot.port}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">کارهای فعال / سقف</dt>
                <dd className="font-mono" dir="ltr">
                  {status?.jobs_active ?? '—'} / {status?.jobs_limit ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">کل کارها / خروجی‌ها / پایپ‌لاین‌ها</dt>
                <dd className="font-mono" dir="ltr">
                  {status?.jobs_total ?? '—'} / {status?.artifacts_total ?? '—'} /{' '}
                  {status?.pipelines_total ?? '—'}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <dt className="text-slate-500">پوشه داده</dt>
                <dd className="font-mono text-xs" dir="ltr">
                  {snapshot.data_dir} — مسیر پایگاه‌داده: {snapshot.db_path}
                </dd>
              </div>
            </dl>
            <div className="mt-3 grid gap-1 text-xs text-slate-500 sm:grid-cols-2">
              <div dir="ltr">
                engines: <span className="font-mono">{snapshot.engines_dir}</span>
              </div>
              <div dir="ltr">
                models: <span className="font-mono">{snapshot.models_dir}</span>
              </div>
              <div dir="ltr">
                artifacts: <span className="font-mono">{snapshot.artifacts_dir}</span>
              </div>
              <div dir="ltr">
                uploads: <span className="font-mono">{snapshot.uploads_dir}</span>
              </div>
              <div dir="ltr">
                tmp: <span className="font-mono">{snapshot.tmp_dir}</span>
              </div>
              <div dir="ltr">
                logs: <span className="font-mono">{snapshot.logs_dir}</span>
              </div>
            </div>

            <h3 className="mt-4 mb-2 text-sm font-semibold">هسته‌های در حال اجرا</h3>
            {(status?.running_engines ?? snapshot.running_engines).length === 0 ? (
              <p className="text-sm text-slate-500">
                هیچ هسته‌ای در حال اجرا نیست. هسته با اولین کار یا بارگذاری مدل اجرا می‌شود.
              </p>
            ) : (
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-right text-slate-500">
                    <th className="p-2">هسته</th>
                    <th className="p-2">مدل</th>
                    <th className="p-2">PID</th>
                    <th className="p-2">وضعیت</th>
                    <th className="p-2">بیکاری</th>
                    <th className="p-2">پوشه مدل</th>
                  </tr>
                </thead>
                <tbody>
                  {(status?.running_engines ?? snapshot.running_engines).map((e) => (
                    <tr key={e.id} className="border-t border-slate-200">
                      <td className="p-2 font-mono">{e.id}</td>
                      <td className="p-2 font-mono">{e.model_id ?? '—'}</td>
                      <td className="p-2 font-mono" dir="ltr">
                        {e.pid ?? '—'}
                      </td>
                      <td className="p-2">
                        {e.busy ? (
                          <span className="rounded bg-sky-100 px-2 py-0.5 text-xs text-sky-800">
                            مشغول
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                            بیکار
                          </span>
                        )}
                      </td>
                      <td className="p-2">{formatDuration(e.idle_seconds)}</td>
                      <td className="max-w-xs truncate p-2 font-mono text-xs" dir="ltr">
                        {e.model_dir || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">لاگ‌ها</h2>
              <span className="font-mono text-xs text-slate-500" dir="ltr">
                {logDir}
              </span>
              <button
                type="button"
                onClick={() => void loadLogs()}
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600"
              >
                تازه‌سازی فهرست
              </button>
            </div>
            {logError && (
              <div className="mb-2 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
                {logError}
              </div>
            )}
            <div className="grid gap-4 lg:grid-cols-3">
              <div>
                {logFiles.length === 0 ? (
                  <p className="text-sm text-slate-500">فایل لاگی پیدا نشد.</p>
                ) : (
                  <ul className="space-y-1">
                    {logFiles.map((f) => (
                      <li key={f.name}>
                        <button
                          type="button"
                          onClick={() => void openLog(f.name)}
                          className={`flex w-full items-center justify-between gap-2 rounded border px-2 py-1.5 text-start text-sm ${
                            logName === f.name
                              ? 'border-slate-800 bg-slate-50'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <span className="truncate font-mono text-xs" dir="ltr">
                            {f.name}
                          </span>
                          <span className="shrink-0 text-xs text-slate-500">
                            {formatBytes(f.size)}
                          </span>
                        </button>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {formatDate(f.modified_at)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="lg:col-span-2">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-slate-600">
                    {logName ? (
                      <>
                        <span className="font-mono" dir="ltr">
                          {logName}
                        </span>
                      </>
                    ) : (
                      'برای مشاهده یک لاگ را انتخاب کنید.'
                    )}
                  </span>
                  <label className="ms-auto flex items-center gap-1 text-xs text-slate-500">
                    آخرین خطوط:
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={logTail}
                      onChange={(e) => setLogTail(Number(e.target.value) || 200)}
                      className="w-20 rounded border border-slate-300 px-1 py-0.5 font-mono text-xs"
                    />
                  </label>
                  {logName && (
                    <button
                      type="button"
                      onClick={() => void openLog(logName)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600"
                    >
                      بارگذاری مجدد
                    </button>
                  )}
                </div>
                {logLoading ? (
                  <p className="text-sm text-slate-500">در حال خواندن…</p>
                ) : logContent ? (
                  <>
                    <div className="mb-1 text-xs text-slate-500">
                      نمایش {logContent.lines.length} خط آخر از {logContent.total_lines} خط
                    </div>
                    <pre
                      dir="ltr"
                      className="max-h-96 overflow-auto rounded border border-slate-200 bg-slate-900 p-3 text-xs leading-5 text-slate-100"
                    >
                      {logContent.lines.join('\n') || '(خالی)'}
                    </pre>
                  </>
                ) : (
                  <pre className="max-h-96 overflow-auto rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-400">
                    —
                  </pre>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-base font-semibold">اطلاعات صفحه</h2>
            <p className="text-sm text-slate-600">
              تنظیمات threads هر هسته در فرم هر بخش (از manifest هسته) است. مسیر مدل‌ها در
              صفحه{' '}
              <a href="/models" className="text-blue-700 underline">
                مدل‌ها
              </a>{' '}
              و خروجی‌ها در{' '}
              <a href="/library" className="text-blue-700 underline">
                کتابخانه
              </a>{' '}
              مدیریت می‌شوند. بستن سرور (Ctrl+C یا SIGTERM) همه پروسه‌های هسته را (process
              group) می‌بندد.
            </p>
          </section>
        </div>
      )}
    </Layout>
  );
}
