// Live audio session over /ws/mic: sends raw f32le PCM frames, receives job events.
// Supports microphone, system/tab audio (getDisplayMedia) and a mixed microphone + system source.
import { useCallback, useEffect, useRef, useState } from 'react';
import { wsUrlFor } from '../api/client';
import {
  acquireLiveAudio,
  startLiveCapture,
  type LiveAudioInput,
  type LiveCapture,
  type LiveSource,
} from '../audio/mic';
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
  /** Audio source captured by the browser (default: microphone only). */
  source?: LiveSource;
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
  const capRef = useRef<LiveCapture | null>(null);
  const acqRef = useRef<LiveAudioInput | null>(null);
  const systemEndedRef = useRef<{ track: MediaStreamTrack; handler: () => void } | null>(null);
  const startedRef = useRef(false);
  // Incremented whenever the capture is cleaned up/reset: an acquisition/capture that resolves
  // after a stop/cancel/reset must stop itself instead of becoming the active capture.
  const genRef = useRef(0);
  const onEventRef = useRef(onEvent);
  const onAudioRef = useRef(onAudio);

  useEffect(() => {
    onEventRef.current = onEvent;
    onAudioRef.current = onAudio;
  }, [onEvent, onAudio]);

  const clearSystemEnded = useCallback(() => {
    const current = systemEndedRef.current;
    if (!current) return;
    systemEndedRef.current = null;
    try {
      current.track.removeEventListener('ended', current.handler);
    } catch {
      // ignore
    }
  }, []);

  const cleanupCapture = useCallback(async () => {
    genRef.current += 1;
    startedRef.current = false;
    clearSystemEnded();
    const acq = acqRef.current;
    acqRef.current = null;
    if (acq) {
      try {
        acq.stop();
      } catch {
        // ignore
      }
    }
    const cap = capRef.current;
    capRef.current = null;
    if (cap) {
      try {
        await cap.stop();
      } catch {
        // ignore
      }
    }
  }, [clearSystemEnded]);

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

  const start = useCallback(
    async (opts: MicStartOptions) => {
      const source = opts.source ?? 'mic';
      // getDisplayMedia/getUserMedia must be invoked directly from the click handler, before
      // any await or WebSocket work; acquire the streams now and hold them until capture starts.
      const acquisitionPromise = acquireLiveAudio(source, opts.deviceLabel);

      // Stop any previous session and advance the generation before awaiting acquisition.
      genRef.current += 1;
      const gen = genRef.current;
      startedRef.current = false;
      clearSystemEnded();
      const oldAcq = acqRef.current;
      acqRef.current = null;
      if (oldAcq) {
        try {
          oldAcq.stop();
        } catch {
          // ignore
        }
      }
      const oldCap = capRef.current;
      capRef.current = null;
      if (oldCap) {
        void oldCap.stop().catch(() => undefined);
      }
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      setState({ ...INITIAL, phase: 'connecting' });
      const rate = opts.rate ?? 16000;
      const onRaw = opts.onRawSamples;

      let acquired: LiveAudioInput;
      try {
        acquired = await acquisitionPromise;
      } catch (e) {
        if (genRef.current === gen) {
          setState((s) => ({
            ...s,
            phase: 'closed',
            error: {
              code: 'mic_error',
              message: e instanceof Error ? e.message : String(e),
            },
          }));
        }
        return;
      }
      if (genRef.current !== gen) {
        acquired.stop();
        return;
      }
      acqRef.current = acquired;

      const systemTrack = acquired.systemStream?.getAudioTracks()[0] ?? null;
      if (systemTrack) {
        const handler = () => {
          if (genRef.current !== gen) return;
          if (startedRef.current) {
            // Sharing stopped from the browser bar: finish the job and keep output so far.
            stop();
          } else {
            void cleanupCapture();
            try {
              wsRef.current?.close();
            } catch {
              // ignore
            }
            setState((s) => ({ ...s, phase: 'closed' }));
          }
        };
        systemTrack.addEventListener('ended', handler);
        systemEndedRef.current = { track: systemTrack, handler };
      }
      if (genRef.current !== gen) {
        void cleanupCapture();
        return;
      }

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrlFor('/ws/mic'));
      } catch (e) {
        void cleanupCapture();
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
          if (genRef.current === gen) void cleanupCapture();
          setState((s) => ({
            ...s,
            phase: 'closed',
            error: { code: 'connect_failed', message: 'اتصال به WebSocket صوت برقرار نشد.' },
          }));
          done();
        };
        ws.onclose = (e: CloseEvent) => {
          if (genRef.current === gen) void cleanupCapture();
          // If the socket closed early (invalid token 4401, bad handshake, server down),
          // leave the 'connecting' phase so the UI shows the error and can retry.
          setState((s) => {
            if (s.phase === 'closed') return s;
            if (s.phase === 'connecting') {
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
            }
            if (s.phase === 'finishing') {
              return { ...s, phase: 'closed' };
            }
            // Recording was interrupted by the host closing the socket; release capture in
            // onclose's cleanupCapture above and let the job polling fetch the result.
            return {
              ...s,
              phase: 'closed',
              error: s.error ?? {
                code: 'connect_failed',
                message: 'اتصال WebSocket صوت بسته شد.',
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
            done();
            const input = acqRef.current;
            if (genRef.current !== gen || !input) {
              // Stopped/cancelled while the handshake was in progress.
              return;
            }
            startedRef.current = true;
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
            // Start capturing only after the host is ready for PCM and the rate is negotiated.
            startLiveCapture(input, {
              targetRate: negotiatedRate,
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
                  // Stopped/cancelled/reset while the audio graph was starting.
                  void cap.stop();
                  return;
                }
                capRef.current = cap;
                acqRef.current = null;
              })
              .catch((err: unknown) => {
                const message = err instanceof Error ? err.message : String(err);
                if (genRef.current === gen) {
                  acqRef.current = null;
                  try {
                    input.stop();
                  } catch {
                    // ignore
                  }
                  setState((s) => ({ ...s, error: { code: 'mic_error', message } }));
                  try {
                    ws.send(JSON.stringify({ type: 'cancel' }));
                  } catch {
                    // ignore
                  }
                } else {
                  try {
                    input.stop();
                  } catch {
                    // ignore
                  }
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
            if (genRef.current === gen) void cleanupCapture();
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
    [cleanupCapture, clearSystemEnded, stop],
  );

  return { ...state, start, stop, cancel, reset };
}
