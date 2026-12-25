// Shown when no engine of the page's kind is installed.
export default function NoEngineNotice({ kindLabel }: { kindLabel: string }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
      <div className="font-semibold">هیچ هسته‌ای برای «{kindLabel}» نصب نیست.</div>
      <p className="mt-1 text-sm">
        هسته را در پوشه data/engines قرار دهید و از{' '}
        <a href="/settings" className="underline">
          صفحه تنظیمات
        </a>{' '}
        اسکن کنید، یا مدل لازم را در{' '}
        <a href="/models" className="underline">
          صفحه مدل‌ها
        </a>{' '}
        نصب کنید.
      </p>
    </div>
  );
}
