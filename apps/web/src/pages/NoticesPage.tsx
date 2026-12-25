// /notices — license notices of all components (PLAN §8), including PDFium/pypdfium2 licenses.
import { useEffect, useState } from 'react';
import { getNoticeFile, getNotices } from '../api/notices';
import Layout from '../components/Layout';
import type { NoticeFile, NoticesResponse } from '../types/api';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function NoticesPage() {
  const [data, setData] = useState<NoticesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<NoticeFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getNotices()
      .then((res) => {
        if (cancelled) return;
        setData(res);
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

  async function open(name: string) {
    setOpenFile(name);
    setFileLoading(true);
    setFileError(null);
    try {
      const res = await getNoticeFile(name);
      setFileContent(res);
    } catch (e) {
      setFileContent(null);
      setFileError(e instanceof Error ? e.message : String(e));
    } finally {
      setFileLoading(false);
    }
  }

  return (
    <Layout
      title="لایسنس‌ها و notices"
      subtitle="فهرست اجزای تشکیل‌دهنده آواکیت، لایسنس هر کدام و نامه‌های لایسنس PDFium/pypdfium2."
      currentPath="/notices"
    >
      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت notices: {error}
        </div>
      )}
      {loading ? (
        <p className="text-slate-600">در حال بارگذاری…</p>
      ) : data ? (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-lg font-semibold">لایسنس اصلی</h2>
            <p className="text-sm text-slate-600">
              کد منبع آواکیت با لایسنس <span className="font-mono">GPL-3.0-or-later</span>{' '}
              منتشر می‌شود ({data.has_license_file ? 'فایل LICENSE موجود است' : 'فایل LICENSE پیدا نشد'}).
              هسته OCR باینا با لایسنس <strong>CC BY-NC 4.0</strong> (فقط استفاده غیرتجاری) در
              ریپوی جدا است و در توزیع اصلی نیست.
            </p>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-lg font-semibold">اجزای تشکیل‌دهنده</h2>
            {data.components.length === 0 ? (
              <p className="text-sm text-slate-500">جدول notices پیدا نشد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="text-right text-slate-500">
                      <th className="p-2">جزء</th>
                      <th className="p-2">نسخه / منبع</th>
                      <th className="p-2">لایسنس</th>
                      <th className="p-2">توضیح</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.components.map((row, i) => (
                      <tr key={i} className="border-t border-slate-200 align-top">
                        <td className="p-2">{row['Component'] ?? ''}</td>
                        <td className="p-2 font-mono text-xs" dir="auto">
                          {row['Version / source'] ?? ''}
                        </td>
                        <td className="p-2">{row['License'] ?? ''}</td>
                        <td className="p-2 text-xs text-slate-600">{row['Notes'] ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-lg font-semibold">PDFium / pypdfium2</h2>
            {!data.pypdfium2.installed ? (
              <p className="text-sm text-amber-800">{data.pypdfium2.note}</p>
            ) : (
              <>
                <p className="text-sm text-slate-600">
                  pypdfium2 نسخه{' '}
                  <span className="font-mono">{data.pypdfium2.version}</span> —{' '}
                  {data.pypdfium2.license ?? 'BSD-3-Clause / Apache-2.0'} —{' '}
                  {data.pypdfium2.files.length} فایل لایسنس همراه بسته (PDFium و کتابخانه‌های
                  همراه آن در pdfium-binaries).
                </p>
                <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
                  {data.pypdfium2.files.map((f) => (
                    <li key={f.name}>
                      <button
                        type="button"
                        onClick={() => void open(f.name)}
                        className={`rounded px-2 py-1 font-mono hover:bg-slate-100 ${
                          openFile === f.name ? 'bg-slate-200' : ''
                        }`}
                        dir="ltr"
                      >
                        {f.name}
                      </button>
                      <span className="ms-1 text-slate-400">{formatBytes(f.size)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          {openFile && (
            <section className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="font-mono text-sm" dir="ltr">
                  {openFile}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setOpenFile(null);
                    setFileContent(null);
                  }}
                  className="ms-auto rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  بستن
                </button>
              </div>
              {fileLoading ? (
                <p className="text-sm text-slate-500">در حال خواندن…</p>
              ) : fileError ? (
                <div className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
                  {fileError}
                </div>
              ) : fileContent ? (
                <pre
                  dir="ltr"
                  className="max-h-[32rem] overflow-auto rounded border border-slate-200 bg-slate-50 p-3 text-xs leading-5"
                >
                  {fileContent.text}
                </pre>
              ) : null}
            </section>
          )}
        </div>
      ) : null}
    </Layout>
  );
}
