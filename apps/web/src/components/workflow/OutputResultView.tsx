// Renders one output-node port result with a type-appropriate preview and download link.
import { useEffect, useState } from 'react';
import { artifactMediaUrl, getArtifact } from '../../api/artifacts';
import type { PipelineRunOutput } from '../../types/api';

export interface OutputResultViewProps {
  result: PipelineRunOutput;
  portLabel?: string;
  compact?: boolean;
}

interface TextDetail {
  id: string;
  text: string | null;
  error: string | null;
}

export default function OutputResultView({ result, portLabel, compact }: OutputResultViewProps) {
  const [detail, setDetail] = useState<TextDetail | null>(null);

  useEffect(() => {
    if (result.type !== 'text') return;
    let cancelled = false;
    getArtifact(result.artifact_id)
      .then((art) => {
        if (cancelled) return;
        setDetail({ id: result.artifact_id, text: art.text ?? '', error: null });
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setDetail({ id: result.artifact_id, text: null, error: e.message });
      });
    return () => {
      cancelled = true;
    };
  }, [result.artifact_id, result.type]);

  const textState = detail && detail.id === result.artifact_id ? detail : null;
  const previewClass = compact ? 'max-h-28' : 'max-h-64';

  return (
    <div dir="rtl" className="space-y-1.5 text-[11px]">
      {result.type === 'text' &&
        (!textState ? (
          <div className="text-slate-400">در حال بارگذاری متن…</div>
        ) : textState.error ? (
          <div className="text-red-700">{textState.error}</div>
        ) : (
          <pre
            dir="auto"
            className={`overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-1.5 text-[11px] text-slate-700 ${previewClass}`}
          >
            {textState.text || '(متن خالی)'}
          </pre>
        ))}
      {result.type === 'image' && (
        <img
          src={artifactMediaUrl(result.artifact_id)}
          alt={portLabel ? `خروجی ${portLabel}` : 'خروجی تصویر'}
          className={`${compact ? 'max-h-36' : 'max-h-80'} w-full rounded border border-slate-200 object-contain`}
        />
      )}
      {result.type === 'audio' && (
        <audio controls src={artifactMediaUrl(result.artifact_id)} className="w-full" />
      )}
      {result.type === 'pdf' && (
        <a
          href={artifactMediaUrl(result.artifact_id)}
          target="_blank"
          rel="noreferrer"
          className="inline-block rounded border border-rose-300 px-2 py-0.5 text-rose-700 hover:border-rose-500"
        >
          بازکردن PDF
        </a>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={artifactMediaUrl(result.artifact_id, true)}
          className="text-sky-700 underline"
        >
          دریافت فایل
        </a>
        <a
          href={`/library?artifact=${encodeURIComponent(result.artifact_id)}`}
          className="text-slate-500 underline"
        >
          کتابخانه
        </a>
        <span className="font-mono text-[10px] text-slate-400" dir="ltr">
          {result.artifact_id.slice(0, 8)}
        </span>
      </div>
    </div>
  );
}
