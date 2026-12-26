// Tracks one REST-started job: partial text, progress, streamed audio and terminal state.
import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelJob, getJob, startJob, type JobEvent, type StartJobRequest } from '../api/jobs';
import { useJobEvents } from './useJobEvents';
import type { Job } from '../types/api';

export interface JobStreamOptions {
  onAudio?: (pcm16B64: string, rate: number) => void;
  onEvent?: (ev: JobEvent) => void;
  onTerminal?: (job: Job) => void;
}

export interface JobStreamState {
  job: Job | null;
  committed: string;
  provisional: string;
  progress: { page: number; page_count: number } | null;
  starting: boolean;
  cancelling: boolean;
  error: string | null;
}

export interface UseJobStreamResult extends JobStreamState {
  start: (req: StartJobRequest) => Promise<Job | null>;
  cancel: () => Promise<void>;
  reset: () => void;
  setJob: (job: Job | null) => void;
}

const INITIAL: JobStreamState = {
  job: null,
  committed: '',
  provisional: '',
  progress: null,
  starting: false,
  cancelling: false,
  error: null,
};

export function useJobStream(opts: JobStreamOptions = {}): UseJobStreamResult {
  const [state, setState] = useState<JobStreamState>(INITIAL);
  const jobIdRef = useRef<string | null>(null);
  const optsRef = useRef(opts);
  const pendingRef = useRef<JobEvent[]>([]);
  const terminalNotifiedRef = useRef<string | null>(null);
  useEffect(() => {
    optsRef.current = opts;
  });

  const applyEvent = useCallback((ev: JobEvent) => {
    const id = jobIdRef.current;
    const evJob = ev.job as Job | undefined;
    const evJobId = ev.job_id ?? evJob?.id;
    if (!id) {
      // Events that arrive before the POST response carries the job id (a fast job may emit
      // partials or audio chunks first) are buffered and replayed once the id is known.
      if (evJobId) {
        pendingRef.current.push(ev);
        if (pendingRef.current.length > 2000) pendingRef.current.shift();
      }
      return;
    }
    if (evJobId !== id) return;
    if (ev.event === 'job://started') {
      if (evJob) setState((s) => ({ ...s, job: evJob }));
      return;
    }
    if (ev.event === 'job://partial') {
      const committed = typeof ev.committed === 'string' ? ev.committed : '';
      const provisional = typeof ev.provisional === 'string' ? ev.provisional : '';
      setState((s) => ({
        ...s,
        committed: committed ? s.committed + committed : s.committed,
        provisional,
      }));
      return;
    }
    if (ev.event === 'job://progress') {
      setState((s) => ({
        ...s,
        progress: { page: Number(ev.page ?? 0), page_count: Number(ev.page_count ?? 0) },
      }));
      return;
    }
    if (ev.event === 'job://audio') {
      const b64 = typeof ev.pcm16_b64 === 'string' ? ev.pcm16_b64 : '';
      if (b64) optsRef.current.onAudio?.(b64, Number(ev.rate) || 16000);
      return;
    }
    if (ev.event === 'job://terminal' && evJob) {
      setState((s) => ({ ...s, job: evJob }));
      if (terminalNotifiedRef.current !== evJob.id) {
        terminalNotifiedRef.current = evJob.id;
        optsRef.current.onTerminal?.(evJob);
      }
    }
  }, []);

  useJobEvents((ev) => {
    optsRef.current.onEvent?.(ev);
    applyEvent(ev);
  });

  // Poll the job while it is active: covers events missed between POST /api/jobs and the
  // WebSocket subscription (e.g. a very fast job finishing before we know its id).
  const activeJobId =
    state.job && (state.job.status === 'queued' || state.job.status === 'running')
      ? state.job.id
      : '';
  useEffect(() => {
    if (!activeJobId) return;
    let cancelled = false;
    const id = window.setInterval(() => {
      getJob(activeJobId)
        .then((j) => {
          if (cancelled) return;
          setState((s) => (s.job && s.job.id === j.id ? { ...s, job: j } : s));
          if (j.status === 'done' || j.status === 'error' || j.status === 'cancelled') {
            if (terminalNotifiedRef.current !== j.id) {
              terminalNotifiedRef.current = j.id;
              optsRef.current.onTerminal?.(j);
            }
          }
        })
        .catch(() => undefined);
    }, 600);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [activeJobId]);

  const start = useCallback(
    async (req: StartJobRequest): Promise<Job | null> => {
      jobIdRef.current = null;
      pendingRef.current = [];
      terminalNotifiedRef.current = null;
      setState({ ...INITIAL, starting: true });
      try {
        const job = await startJob(req);
        jobIdRef.current = job.id;
        setState((s) => ({ ...s, job, starting: false }));
        // Replay the events that arrived while the POST response was in flight.
        const buffered = pendingRef.current;
        pendingRef.current = [];
        for (const ev of buffered) applyEvent(ev);
        // The job may already have produced partials/text before we knew its id; sync once.
        try {
          const fresh = await getJob(job.id);
          setState((s) => (s.job && s.job.id === fresh.id ? { ...s, job: fresh } : s));
        } catch {
          // ignore
        }
        return job;
      } catch (e) {
        setState((s) => ({
          ...s,
          starting: false,
          error: e instanceof Error ? e.message : String(e),
        }));
        return null;
      }
    },
    [applyEvent],
  );

  const cancel = useCallback(async () => {
    const id = jobIdRef.current;
    if (!id) return;
    setState((s) => ({ ...s, cancelling: true }));
    try {
      const job = await cancelJob(id);
      setState((s) => ({ ...s, job, cancelling: false }));
    } catch (e) {
      setState((s) => ({
        ...s,
        cancelling: false,
        error: e instanceof Error ? e.message : String(e),
      }));
    }
  }, []);

  const reset = useCallback(() => {
    jobIdRef.current = null;
    pendingRef.current = [];
    terminalNotifiedRef.current = null;
    setState(INITIAL);
  }, []);

  const setJob = useCallback((job: Job | null) => {
    setState((s) => ({ ...s, job }));
  }, []);

  return { ...state, start, cancel, reset, setJob };
}
