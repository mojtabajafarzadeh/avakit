// Warns about the selected engine model: not installed / not verified, and its usage type
// (commercial vs non-commercial vs unknown) from the model's license.
import type { EngineDescriptor, ModelStatus } from '../types/api';
import { USAGE_LABELS, usageType } from '../lib/format';

export interface ModelWarningProps {
  engine: EngineDescriptor | null;
  modelId: string;
  models: ModelStatus[];
}

export default function ModelWarning({ engine, modelId, models }: ModelWarningProps) {
  if (!engine || !modelId || engine.models.length === 0) return null;
  const st = models.find((m) => m.engine_id === engine.id && m.model_id === modelId);
  if (!st) return null;
  const notices: { key: string; cls: string; text: string }[] = [];
  if (!st.complete) {
    notices.push({
      key: 'install',
      cls: 'border-amber-300 bg-amber-50 text-amber-900',
      text: `مدل ${modelId} برای هسته ${engine.id} نصب و تأیید نشده است.`,
    });
  }
  const usage = usageType(st.commercial_use);
  if (usage === 'noncommercial') {
    notices.push({
      key: 'usage',
      cls: 'border-amber-400 bg-amber-50 text-amber-900',
      text: `نوع استفاده مدل ${modelId}: ${USAGE_LABELS.noncommercial} (لایسنس: ${st.license ?? 'نامشخص'}). استفاده تجاری از این مدل مجاز نیست.`,
    });
  } else if (usage === 'unknown') {
    notices.push({
      key: 'usage',
      cls: 'border-slate-300 bg-slate-50 text-slate-700',
      text: `نوع استفاده مدل ${modelId} (تجاری یا غیرتجاری) مشخص نیست؛ لایسنس: ${st.license ?? 'نامشخص'}.`,
    });
  }
  if (notices.length === 0) return null;
  return (
    <div className="space-y-2">
      {notices.map((n) => (
        <div key={n.key} className={`rounded-lg border p-3 text-sm ${n.cls}`}>
          {n.text}
          {n.key === 'install' && (
            <>
              {' '}
              <a href="/models" className="font-medium underline">
                رفتن به صفحه مدل‌ها برای دانلود یا ورود فایل
              </a>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
