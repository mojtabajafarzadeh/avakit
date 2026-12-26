// Home: overview of the four sections, installed engines, and quick navigation.
import Layout from '../components/Layout';
import { useEngines } from '../hooks/useEngines';
import { USAGE_SHORT_LABELS, kindLabel, usageType } from '../lib/format';
import type { EngineDescriptor } from '../types/api';

const SECTIONS: { kind: EngineDescriptor['kind']; path: string; desc: string }[] = [
  { kind: 'stt', path: '/stt', desc: 'صدا یا میکروفون → متن با زمان‌بندی (SRT/TXT/JSON)' },
  { kind: 'tts', path: '/tts', desc: 'متن → گفتار با پخش هم‌زمان هنگام تولید' },
  { kind: 'denoise', path: '/denoise', desc: 'نویز کنسلینگ صدا با مقایسه A/B و خروجی WAV' },
  { kind: 'ocr', path: '/ocr', desc: 'تصویر یا PDF → متن فارسی + کادر خطوط' },
];

export default function HomePage() {
  const { engines, errors, rescan, loading } = useEngines();

  return (
    <Layout
      title="آواکیت"
      subtitle="استودیوی محلی و آفلاین صدا و متن: صدا به متن، متن به صدا، نویز کنسلینگ و تصویر به متن."
      currentPath="/"
    >
      {Object.keys(errors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map((s) => {
          const list = engines.filter((e) => e.kind === s.kind);
          return (
            <a
              key={s.kind}
              href={s.path}
              className="block rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400"
            >
              <div className="font-semibold">{kindLabel(s.kind)}</div>
              <div className="mt-1 text-sm text-slate-600">{s.desc}</div>
              <div className="mt-2 text-sm text-slate-600">
                {list.length > 0
                  ? `هسته‌های نصب‌شده: ${list.map((e) => e.id).join('، ')}`
                  : 'هسته‌ای نصب نشده است'}
              </div>
            </a>
          );
        })}
      </section>

      <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">فهرست هسته‌ها</h2>
          <button
            type="button"
            disabled={loading}
            onClick={() => void rescan()}
            className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
          >
            {loading ? 'در حال اسکن…' : 'اسکن مجدد پوشه هسته‌ها'}
          </button>
        </div>
        {engines.length === 0 ? (
          <p className="text-slate-600">
            هیچ هسته‌ای یافت نشد. پوشه هسته را در پوشه engines داده آواکیت قرار دهید (مسیر در صفحه
            تنظیمات دیده می‌شود).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-right text-slate-500">
                  <th className="p-2">شناسه</th>
                  <th className="p-2">نسخه</th>
                  <th className="p-2">بخش</th>
                  <th className="p-2">مدل پیش‌فرض</th>
                  <th className="p-2">ورودی‌ها</th>
                  <th className="p-2">مدل‌ها</th>
                </tr>
              </thead>
              <tbody>
                {engines.map((e) => (
                  <tr key={e.id} className="border-t border-slate-200">
                    <td className="p-2 font-mono">{e.id}</td>
                    <td className="p-2 font-mono">{e.version}</td>
                    <td className="p-2">{kindLabel(e.kind)}</td>
                    <td className="p-2 font-mono">{e.default_model ?? '—'}</td>
                    <td className="p-2">{e.accepts.map((a) => a.type).join('، ')}</td>
                    <td className="p-2 font-mono text-xs">
                      {e.models.length > 0
                        ? e.models
                            .map(
                              (m) =>
                                `${m.id} (${USAGE_SHORT_LABELS[usageType(m.commercial_use)]})`,
                            )
                            .join('، ')
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Layout>
  );
}
