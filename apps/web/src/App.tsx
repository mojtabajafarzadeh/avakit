import { useEffect, useState } from 'react';
import { listEngines } from './api/engines';
import LibraryPage from './pages/LibraryPage';
import ModelsPage from './pages/ModelsPage';
import type { EngineDescriptor, EnginesResponse } from './types/api';

const SECTIONS = [
  { kind: 'stt', label: 'تبدیل گفتار به متن', path: '/stt' },
  { kind: 'denoise', label: 'حذف نویز', path: '/denoise' },
  { kind: 'tts', label: 'تبدیل متن به گفتار', path: '/tts' },
  { kind: 'ocr', label: 'تشخیص متن تصویر', path: '/ocr' },
] as const;

const NAV = [
  { path: '/', label: 'خانه' },
  { path: '/library', label: 'کتابخانه' },
  { path: '/models', label: 'مدل‌ها' },
] as const;

export default function App() {
  const path = window.location.pathname;
  if (path === '/library' || path.startsWith('/library/')) {
    return <LibraryPage />;
  }
  if (path === '/models' || path.startsWith('/models/')) {
    return <ModelsPage />;
  }
  return <HomePage />;
}

function HomePage() {
  const [data, setData] = useState<EnginesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listEngines()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="min-h-screen p-6" dir="rtl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold">آواکیت</h1>
        <p className="text-sm text-slate-600">استودیوی محلی و آفلاین صدا و متن</p>
        <nav className="mt-3 flex gap-4 text-sm">
          {NAV.map((n) => (
            <a key={n.path} href={n.path} className="text-blue-700 underline">
              {n.label}
            </a>
          ))}
        </nav>
      </header>

      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت فهرست هسته‌ها: {error}
        </div>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map((s) => {
          const engines = (data?.engines ?? []).filter((e: EngineDescriptor) => e.kind === s.kind);
          return (
            <a
              key={s.kind}
              href={s.path}
              className="block rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400"
            >
              <div className="font-semibold">{s.label}</div>
              <div className="mt-1 text-sm text-slate-600">
                {engines.length > 0
                  ? `هسته‌های نصب‌شده: ${engines.map((e) => e.id).join('، ')}`
                  : 'هسته‌ای نصب نشده است'}
              </div>
            </a>
          );
        })}
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-lg font-semibold">فهرست هسته‌ها</h2>
        {!data ? (
          <p className="text-slate-600">در حال بارگذاری…</p>
        ) : data.engines.length === 0 ? (
          <p className="text-slate-600">هیچ هسته‌ای یافت نشد. پوشه هسته را در ~/.local/share/avakit/engines قرار دهید.</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-right text-slate-500">
                <th className="p-2">شناسه</th>
                <th className="p-2">نسخه</th>
                <th className="p-2">بخش</th>
                <th className="p-2">مدل پیش‌فرض</th>
                <th className="p-2">ورودی‌ها</th>
              </tr>
            </thead>
            <tbody>
              {data.engines.map((e) => (
                <tr key={e.id} className="border-t border-slate-200">
                  <td className="p-2 font-mono">{e.id}</td>
                  <td className="p-2">{e.version}</td>
                  <td className="p-2">{e.kind}</td>
                  <td className="p-2">{e.default_model ?? '—'}</td>
                  <td className="p-2">{e.accepts.map((a) => a.type).join('، ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && Object.keys(data.errors).length > 0 && (
          <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-800">
            هسته‌های نامعتبر: {Object.entries(data.errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
          </div>
        )}
      </section>
    </div>
  );
}
