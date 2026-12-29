// Shared application shell: header with token entry, navigation, WebSocket status banner.
import { useEffect, useState, type ReactNode } from 'react';
import { clearToken, getToken, saveToken } from '../api/client';
import { isEventBusConnected, resetEventBus, subscribeConnection } from '../api/eventBus';
import { useTheme } from '../hooks/useTheme';

export const NAV_ITEMS = [
  { path: '/', label: 'خانه' },
  { path: '/stt', label: 'صدا به متن' },
  { path: '/tts', label: 'متن به صدا' },
  { path: '/denoise', label: 'نویز کنسلینگ' },
  { path: '/ocr', label: 'تصویر به متن' },
  { path: '/summarize', label: 'خلاصه‌سازی' },
  { path: '/translate', label: 'ترجمه' },
  { path: '/pipelines', label: 'پایپ‌لاین‌ها' },
  { path: '/library', label: 'کتابخانه' },
  { path: '/models', label: 'مدل‌ها' },
  { path: '/settings', label: 'تنظیمات' },
  { path: '/notices', label: 'لایسنس‌ها' },
] as const;

function SunIcon({ visible }: { visible: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`absolute inset-0 m-auto h-4 w-4 transition-all duration-300 ease-out ${
        visible ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'
      }`}
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon({ visible }: { visible: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`absolute inset-0 m-auto h-4 w-4 transition-all duration-300 ease-out ${
        visible ? 'rotate-0 scale-100 opacity-100' : 'rotate-90 scale-0 opacity-0'
      }`}
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </svg>
  );
}

function TokenDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [value, setValue] = useState('');
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl"
        dir="rtl"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          saveToken(value);
          resetEventBus();
          onClose();
          window.location.reload();
        }}
      >
        <h2 className="text-lg font-semibold">توکن نشست API</h2>
        <p className="mt-1 text-sm text-slate-600">
          توکنی که سرور هنگام اجرا (در خروجی run.sh یا ترمینال) چاپ کرده است را وارد کنید. این توکن
          فقط در همین تب مرورگر نگه داشته می‌شود.
        </p>
        <input
          type="password"
          dir="ltr"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="API token"
          className="mt-3 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
        />
        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm"
          >
            انصراف
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                clearToken();
                setValue('');
              }}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm"
            >
              پاک کردن
            </button>
            <button
              type="submit"
              disabled={!value.trim()}
              className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            >
              ذخیره و اتصال مجدد
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export interface LayoutProps {
  title: string;
  subtitle?: string;
  currentPath: string;
  children: ReactNode;
}

export default function Layout({ title, subtitle, currentPath, children }: LayoutProps) {
  const [connected, setConnected] = useState(() => isEventBusConnected());
  const [tokenOpen, setTokenOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const hasToken = !!getToken();

  useEffect(() => {
    return subscribeConnection(setConnected);
  }, []);

  return (
    <div className="min-h-screen" dir="rtl">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <a href="/" className="text-xl font-bold text-slate-900">
            آواکیت
          </a>
          <span className="text-xs text-slate-500">استودیوی محلی و آفلاین صدا و متن</span>
          <span className="ms-auto flex items-center gap-2 text-xs">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                connected ? 'bg-emerald-500' : 'bg-red-500'
              }`}
            />
            <span className={connected ? 'text-emerald-700' : 'text-red-700'}>
              {connected ? 'اتصال زنده برقرار است' : 'اتصال زنده قطع است'}
            </span>
            <button
              type="button"
              onClick={() => setTokenOpen(true)}
              className={`ms-2 rounded border px-2 py-0.5 text-xs ${
                hasToken
                  ? 'border-slate-300 text-slate-700 hover:border-slate-500'
                  : 'border-amber-400 bg-amber-50 text-amber-800'
              }`}
            >
              {hasToken ? 'تغییر توکن' : 'ورود توکن'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
              title={theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
              className="relative inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-300 text-slate-700 transition-all duration-200 hover:border-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 active:scale-90"
            >
              <SunIcon visible={theme === 'light'} />
              <MoonIcon visible={theme === 'dark'} />
            </button>
          </span>
        </div>
        <nav className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 pb-2 text-sm">
          {NAV_ITEMS.map((n) => {
            const active =
              n.path === '/' ? currentPath === '/' : currentPath === n.path || currentPath.startsWith(`${n.path}/`);
            return (
              <a
                key={n.path}
                href={n.path}
                className={`rounded-md px-3 py-1.5 ${
                  active
                    ? 'bg-slate-800 font-medium text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {n.label}
              </a>
            );
          })}
        </nav>
      </header>
      <TokenDialog open={tokenOpen} onClose={() => setTokenOpen(false)} />
      <main className="mx-auto max-w-7xl px-4 py-6">
        <div className="mb-5 flex items-baseline justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{title}</h1>
            {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
