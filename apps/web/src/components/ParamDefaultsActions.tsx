// Reset and «ذخیره به‌عنوان پیش‌فرض» controls shown under every section page's ParamForm.
export interface ParamDefaultsActionsProps {
  onReset: () => void;
  onSave: () => void;
  saving?: boolean;
  disabled?: boolean;
  message?: { ok: boolean; text: string } | null;
}

export default function ParamDefaultsActions({
  onReset,
  onSave,
  saving,
  disabled,
  message,
}: ParamDefaultsActionsProps) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={onReset}
        disabled={disabled}
        className="text-xs text-slate-500 underline disabled:opacity-50"
      >
        بازگرداندن مقدارهای پیش‌فرض
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={disabled || saving}
        className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
      >
        {saving ? 'در حال ذخیره…' : 'ذخیره به‌عنوان پیش‌فرض'}
      </button>
      {message && (
        <span className={`text-xs ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>
          {message.text}
        </span>
      )}
    </div>
  );
}
