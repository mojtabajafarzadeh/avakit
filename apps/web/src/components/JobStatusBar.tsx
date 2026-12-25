// Common job controls: status badge, progress, cancel, error box.
import type { Job } from '../types/api';
import { statusBadge, statusLabel } from '../lib/format';

export interface JobStatusBarProps {
  job: Job | null;
  onCancel?: () => void;
  cancelling?: boolean;
  progress?: { page: number; page_count: number } | null;
}

export default function JobStatusBar({ job, onCancel, cancelling, progress }: JobStatusBarProps) {
  if (!job) return null;
  const active = job.status === 'queued' || job.status === 'running';
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-slate-600">شناسه کار:</span>
        <span className="font-mono text-sm" dir="ltr">
          {job.id}
        </span>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadge(job.status)}`}>
          {statusLabel(job.status)}
        </span>
        {job.model_id && (
          <span className="text-xs text-slate-500">
            مدل: <span className="font-mono">{job.model_id}</span>
          </span>
        )}
        {active && onCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={onCancel}
            className="ms-auto rounded border border-red-300 px-3 py-1 text-sm text-red-700 hover:border-red-600 disabled:opacity-50"
          >
            {cancelling ? 'در حال لغو…' : 'لغو'}
          </button>
        )}
      </div>
      {active && (
        <div className="mt-3">
          {progress && progress.page_count > 0 ? (
            <>
              <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
                <div
                  className="h-full bg-sky-500 transition-all"
                  style={{ width: `${(progress.page / Math.max(1, progress.page_count)) * 100}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-slate-500">
                صفحه {progress.page} از {progress.page_count}
              </div>
            </>
          ) : (
            <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
              <div className="h-full w-1/3 animate-pulse bg-sky-500" />
            </div>
          )}
        </div>
      )}
      {(job.error_code || job.error_message) && job.status === 'error' && (
        <div className="mt-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          <div className="font-semibold">خطا: {job.error_code ?? 'error'}</div>
          {job.error_message && <div className="mt-1 break-words">{job.error_message}</div>}
        </div>
      )}
      {job.artifact_error && (
        <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          خروجی ذخیره نشد: {job.artifact_error}
        </div>
      )}
    </div>
  );
}
