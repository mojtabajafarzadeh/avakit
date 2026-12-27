// Live microphone session over /ws/mic: sends raw f32le PCM frames, receives job events.
import { useCallback, useEffect, useRef, useState } from 'react';
import { wsUrlFor } from '../api/client';
import { startMicCapture, type MicCapture } from '../audio/mic';
import type { JobEvent } from '../api/jobs';
import type { Job } from '../types/api';

export type MicPhase = 'idle' | 'connecting' | 'recording' | 'finishing' | 'closed';

export interface MicStartOptions {
  engine_id: string;
  model_id?: string | null;
  model_dir?: string | null;
  params?: Record<string, unknown>;
  rate?: number;
  deviceLabel?: string;
  /** Called with each captured Float32 mono chunk before it is sent (for A/B "before" audio). */
  onRawSamples?: (samples: Float32Array) => void;
}

export interface MicSessionState {
  phase: MicPhase;
  jobId: string | null;
  error: { code: string; message: string } | null;
  job: Job | null;
  artifactId: string | null;
  status: string | null;
  /** Raw bytes sent to the host so far. */
  bytesSent: number;
  startedAt: number | null;
  committed: string;
  provisional: string;
  progress: { page: number; page_count: number } | null;
}

export interface UseMicSessionResult extends MicSessionState {
  start: (opts: MicStartOptions) => Promise<void>;
  stop: () => void;
  cancel: () => void;
  reset: () => void;
}

const INITIAL: MicSessionState = {
  phase: 'idle',
  jobId: null,
  error: null,
  job: null,
  artifactId: null,
  status: null,
  bytesSent: 0,
  startedAt: null,
  committed: '',
  provisional: '',
  progress: null,
};

export function useMicSession(
  onEvent: (ev: JobEvent) => void,
  onAudio?: (pcm16B64: string, rate: number) => void,
): UseMicSessionResult {
  const [state, setState] = useState<MicSessionState>(INITIAL);
  const wsRef = useRef<WebSocket | null>(null);
  const capRef = useRef<MicCapture | null>(null);
  // Incremented whenever the capture is cleaned up/reset: a `startMicCapture` that resolves
  // after a stop/cancel/reset must stop itself instead of becoming the active capture.
  const genRef = useRef(0);
  const onEventRef = useRef(onEvent);
  const onAudioRef = useRef(onAudio);

  useEffect(() => {
    onEventRef.current = onEvent;
    onAudioRef.current = onAudio;
  }, [onEvent, onAudio]);

  const cleanupCapture = useCallback(async () => {
    genRef.current += 1;
    const cap = capRef.current;
    capRef.current = null;
    if (cap) {
      try {
        await cap.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      void cleanupCapture();
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, [cleanupCapture]);

  const start = useCallback(
    async (opts: MicStartOptions) => {
      await cleanupCapture();
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      setState({ ...INITIAL, phase: 'connecting' });
      const gen = genRef.current;
      const rate = opts.rate ?? 16000;
      const onRaw = opts.onRawSamples;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrlFor('/ws/mic'));
      } catch (e) {
        setState((s) => ({
          ...s,
          phase: 'closed',
          error: { code: 'connect_failed', message: e instanceof Error ? e.message : String(e) },
        }));
        return;
      }
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      await new Promise<void>((resolve) => {
        let resolved = false;
        const done = () => {
          if (!resolved) {
            resolved = true;
            resolve();
          }
        };
        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'start',
              engine_id: opts.engine_id,
              model_id: opts.model_id ?? null,
              model_dir: opts.model_dir ?? null,
              params: opts.params ?? {},
              rate,
            }),
          );
        };
        ws.onerror = () => {
          setState((s) => ({
            ...s,
            phase: 'closed',
            error: { code: 'connect_failed', message: 'اتصال به WebSocket صوت برقرار نشد.' },
          }));
          done();
        };
        ws.onclose = (e: CloseEvent) => {
          // If the socket closed before `mic://started` (invalid token 4401, bad handshake,
          // server down), leave the 'connecting' phase so the UI shows the error and can retry.
          setState((s) => {
            if (s.phase !== 'connecting') return s;
            const message =
              e.code === 4401
                ? 'توکن نشست نامعتبر است؛ توکن را از منوی بالا وارد کنید.'
                : e.code === 4400
                  ? 'درخواست شروع ضبط نامعتبر بود.'
                  : 'اتصال WebSocket صوت بسته شد.';
            return {
              ...s,
              phase: 'closed',
              error: s.error ?? {
                code: e.code === 4401 ? 'forbidden' : 'connect_failed',
                message,
              },
            };
          });
          done();
        };
        ws.onmessage = (e: MessageEvent) => {
          if (typeof e.data !== 'string') return;
          let ev: JobEvent;
          try {
            ev = JSON.parse(e.data) as JobEvent;
          } catch {
            return;
          }
          const event = ev.event;
          if (event === 'mic://started') {
            const negotiatedRate = typeof ev.rate === 'number' ? ev.rate : rate;
            const jobId = String(ev.job_id ?? '');
            setState((s) => ({
              ...s,
              phase: 'recording',
              jobId,
              startedAt: Date.now(),
              error: null,
              committed: '',
              provisional: '',
              progress: null,
            }));
            done();
            // Start capturing only after the host is ready for PCM.
            startMicCapture({
              targetRate: negotiatedRate,
              deviceLabel: opts.deviceLabel,
              onSamples: (buf) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(buf);
                  onRaw?.(new Float32Array(buf));
                  setState((s) => ({ ...s, bytesSent: s.bytesSent + buf.byteLength }));
                }
              },
              onError: (message) => {
                setState((s) => ({ ...s, error: { code: 'mic_error', message } }));
              },
            })
              .then((cap) => {
                if (genRef.current !== gen) {
                  // Stopped/cancelled/reset while getUserMedia was still pending.
                  void cap.stop();
                  return;
                }
                capRef.current = cap;
              })
              .catch((err: unknown) => {
                const message = err instanceof Error ? err.message : String(err);
                setState((s) => ({ ...s, error: { code: 'mic_error', message } }));
                try {
                  ws.send(JSON.stringify({ type: 'cancel' }));
                } catch {
                  // ignore
                }
                done();
              });
            return;
          }
          if (event === 'mic://error') {
            setState((s) => ({
              ...s,
              error: { code: String(ev.code ?? 'error'), message: String(ev.message ?? '') },
            }));
            onEventRef.current(ev);
            // A mic://error before mic://started is followed by the server closing the socket;
            // release the start() promise here as well so a lost close cannot hang it.
            done();
            return;
          }
          if (event === 'mic://closed') {
            setState((s) => ({
              ...s,
              phase: 'closed',
              status: String(ev.status ?? ''),
              artifactId:
                typeof ev.artifact_id === 'string' ? ev.artifact_id : s.artifactId,
              error: ev.error_code
                ? {
                    code: String(ev.error_code),
                    message: String(ev.error_message ?? ''),
                  }
                : s.error,
            }));
            onEventRef.current(ev);
            done();
            return;
          }
          if (event === 'job://audio') {
            const b64 = typeof ev.pcm16_b64 === 'string' ? ev.pcm16_b64 : '';
            if (b64) onAudioRef.current?.(b64, Number(ev.rate) || 16000);
          }
          if (event === 'job://partial') {
            const committed = typeof ev.committed === 'string' ? ev.committed : '';
            const provisional = typeof ev.provisional === 'string' ? ev.provisional : '';
            setState((s) => ({
              ...s,
              committed: committed ? s.committed + committed : s.committed,
              provisional,
            }));
          }
          if (event === 'job://progress') {
            setState((s) => ({
              ...s,
              progress: { page: Number(ev.page ?? 0), page_count: Number(ev.page_count ?? 0) },
            }));
          }
          if (event === 'job://terminal' && ev.job) {
            setState((s) => ({ ...s, job: ev.job as Job }));
          }
          onEventRef.current(ev);
        };
      });
    },
    [cleanupCapture],
  );

  const stop = useCallback(() => {
    void cleanupCapture();
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'end' }));
      setState((s) => ({ ...s, phase: 'finishing' }));
    } else {
      setState((s) => ({ ...s, phase: 'closed' }));
    }
  }, [cleanupCapture]);

  const cancel = useCallback(() => {
    void cleanupCapture();
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'cancel' }));
      setState((s) => ({ ...s, phase: 'finishing' }));
    } else {
      setState((s) => ({ ...s, phase: 'closed' }));
    }
  }, [cleanupCapture]);

  const reset = useCallback(() => {
    void cleanupCapture();
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    setState(INITIAL);
  }, [cleanupCapture]);

  return { ...state, start, stop, cancel, reset };
}
