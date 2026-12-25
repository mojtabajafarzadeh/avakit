// Warns when the selected engine model is not installed / not verified.
import type { EngineDescriptor, ModelStatus } from '../types/api';

export interface ModelWarningProps {
  engine: EngineDescriptor | null;
  modelId: string;
  models: ModelStatus[];
}

export default function ModelWarning({ engine, modelId, models }: ModelWarningProps) {
  if (!engine || !modelId || engine.models.length === 0) return null;
  const st = models.find((m) => m.engine_id === engine.id && m.model_id === modelId);
  if (!st) return null;
  if (st.complete) return null;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      مدل <span className="font-mono">{modelId}</span> برای هسته{' '}
      <span className="font-mono">{engine.id}</span> نصب و تأیید نشده است.{' '}
      <a href="/models" className="font-medium underline">
        رفتن به صفحه مدل‌ها برای دانلود یا ورود فایل
      </a>
    </div>
  );
}
