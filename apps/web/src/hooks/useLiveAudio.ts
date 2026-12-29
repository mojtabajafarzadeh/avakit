// Live audio output: plays streamed `job://audio` chunks (Web Audio), keeps PCM for a live
// waveform and builds the final WAV blob. Playback starts as soon as the first chunk arrives
// (PLAN card 14).
import { useCallback, useEffect, useRef, useState } from 'react';
import { StreamingWavPlayer, b64ToBytes, pcm16BytesToFloat32 } from '../audio/wavPlayer';

export interface UseLiveAudioResult {
  unlock: (rate?: number) => Promise<void>;
  push: (pcm16B64: string, rate: number) => void;
  reset: () => void;
  stop: () => void;
  setMuted: (muted: boolean) => void;
  wavBlob: () => Blob | null;
  getSamples: () => Float32Array;
  receivedSamples: number;
}

export function useLiveAudio(): UseLiveAudioResult {
  const [player] = useState(() => new StreamingWavPlayer());
  const chunksRef = useRef<Float32Array[]>([]);
  const [receivedSamples, setReceivedSamples] = useState(0);

  useEffect(() => {
    return () => {
      player.stop();
    };
  }, [player]);

  const unlock = useCallback(
    async (rate?: number) => {
      await player.unlock(rate);
    },
    [player],
  );

  const push = useCallback(
    (pcm16B64: string, rate: number) => {
      player.push(pcm16B64, rate);
      const f32 = pcm16BytesToFloat32(b64ToBytes(pcm16B64));
      chunksRef.current.push(f32);
      setReceivedSamples((n) => n + f32.length);
    },
    [player],
  );

  const reset = useCallback(() => {
    player.reset();
    chunksRef.current = [];
    setReceivedSamples(0);
  }, [player]);

  const stop = useCallback(() => {
    player.stop();
  }, [player]);

  const setMuted = useCallback(
    (muted: boolean) => {
      player.setMuted(muted);
    },
    [player],
  );

  const wavBlob = useCallback(() => player.wavBlob(), [player]);

  const getSamples = useCallback(() => {
    let total = 0;
    for (const c of chunksRef.current) total += c.length;
    const out = new Float32Array(total);
    let off = 0;
    for (const c of chunksRef.current) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }, []);

  return { unlock, push, reset, stop, setMuted, wavBlob, getSamples, receivedSamples };
}
