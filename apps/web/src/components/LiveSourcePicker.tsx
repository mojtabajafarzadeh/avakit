// Shared source picker for live microphone/system-audio capture on STT and Denoise pages.
import type { LiveSource } from '../audio/mic';

export interface LiveSourcePickerProps {
  value: LiveSource;
  onChange: (source: LiveSource) => void;
  systemSupported: boolean;
  disabled?: boolean;
}

const OPTIONS: Array<{ value: LiveSource; label: string; needsSystem: boolean }> = [
  { value: 'mic', label: 'میکروفون من', needsSystem: false },
  { value: 'system', label: 'صدای سیستم / تب ویدیوکال', needsSystem: true },
  { value: 'mixed', label: 'میکروفون + صدای سیستم (ترکیبی)', needsSystem: true },
];

export default function LiveSourcePicker({
  value,
  onChange,
  systemSupported,
  disabled = false,
}: LiveSourcePickerProps) {
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium text-slate-700">منبع صدای زنده</div>
      <div
        role="radiogroup"
        aria-label="منبع صدای زنده"
        className="flex flex-wrap gap-2"
      >
        {OPTIONS.map((opt) => {
          const optionDisabled = disabled || (opt.needsSystem && !systemSupported);
          const selected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={optionDisabled}
              onClick={() => onChange(opt.value)}
              className={`rounded px-3 py-1.5 text-sm ${
                selected
                  ? 'bg-slate-800 text-white'
                  : 'border border-slate-300 bg-white text-slate-800 disabled:cursor-not-allowed disabled:opacity-50'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs leading-6 text-slate-500">
        در پنجرهٔ اشتراک مرورگر، تب ویدیوکال (یا صفحه) را انتخاب کنید و گزینهٔ «اشتراک صدا / Share
        audio» را روشن کنید. برای حالت ترکیبی استفاده از هدفون توصیه می‌شود تا صدای بلندگو دوباره از
        میکروفون وارد نشود.
      </p>
      {!systemSupported && (
        <p className="text-xs text-amber-700">
          ضبط صدای سیستم در این مرورگر پشتیبانی نمی‌شود؛ فقط میکروفون در دسترس است. برای ضبط صدای
          تب/صفحه از Chrome یا Edge نسخهٔ دسکتاپ استفاده کنید.
        </p>
      )}
    </div>
  );
}
