// Fallback sync: when a tracked job reaches a terminal state, fetch the final job record
// once (in case WebSocket events were missed while the POST /api/jobs request was in flight).
import { useEffect } from 'react';
import { getJob } from '../api/jobs';
import type { UseJobStreamResult } from './useJobStream';

export function useTerminalJobSync(stream: UseJobStreamResult): void {
  const job = stream.job;
  const setJob = stream.setJob;
  const id = job?.id ?? '';
  const terminal =
    !!job && (job.status === 'done' || job.status === 'error' || job.status === 'cancelled');
  useEffect(() => {
    if (!id || !terminal) return;
    let cancelled = false;
    getJob(id)
      .then((j) => {
        if (!cancelled) setJob(j);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, terminal, setJob]);
}
