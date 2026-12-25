// «ارسال به…»: targets come from the host Router (/api/artifact-targets/{artifact_id}).
import { useEffect, useState } from 'react';
import { getArtifactTargets, sendArtifact } from '../api/artifacts';
import type { ArtifactTarget, Job } from '../types/api';

export interface SendToMenuProps {
  artifactId: string | null;
  onSent?: (job: Job, engineId: string) => void;
  label?: string;
}

export default function SendToMenu({ artifactId, onSent, label = 'ارسال به…' }: SendToMenuProps) {
  const [targets, setTargets] = useState<ArtifactTarget[] | null>(null);
  const [targetId, setTargetId] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!artifactId) return;
    let cancelled = false;
    getArtifactTargets(artifactId)
      .then((r) => {
        if (cancelled) return;
        setTargets(r.targets);
        setTargetId(r.targets[0]?.id ?? '');
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setTargets([]);
        setMessage({ ok: false, text: e.message });
      });
    return () => {
      cancelled = true;
    };
  }, [artifactId]);

  if (!artifactId) return null;

  async function handleSend() {
    if (!artifactId || !targetId) return;
    setSending(true);
    setMessage(null);
    try {
      const job = await sendArtifact(artifactId, { engine_id: targetId });
      setMessage({
        ok: true,
        text: `کار ${job.id.slice(0, 8)} برای هسته ${targetId} ساخته شد (وضعیت: ${job.status}).`,
      });
      onSent?.(job, targetId);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold">{label}</h3>
      {targets === null ? (
        <p className="text-sm text-slate-500">در حال بررسی مقصدها…</p>
      ) : targets.length === 0 ? (
        <p className="text-sm text-slate-500">هسته مناسبی برای این نوع خروجی نصب نیست.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            dir="ltr"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm"
          >
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} ({t.kind})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={sending || !targetId}
            onClick={() => void handleSend()}
            className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {sending ? 'در حال ارسال…' : 'ارسال'}
          </button>
        </div>
      )}
      {message && (
        <div
          className={`mt-2 rounded p-2 text-sm ${
            message.ok
              ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border border-red-300 bg-red-50 text-red-700'
          }`}
        >
          {message.text}
          {message.ok && (
            <a href="/library" className="ms-2 text-blue-700 underline">
              مشاهده در کتابخانه
            </a>
          )}
        </div>
      )}
    </div>
  );
}
