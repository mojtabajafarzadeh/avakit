// Persisted selection of the live audio source (microphone, system/tab audio, or both).
import { useCallback, useState } from 'react';
import { isSystemAudioCaptureSupported, type LiveSource } from '../audio/mic';

const STORAGE_KEY = 'avakit-live-source';

function isLiveSource(value: string | null): value is LiveSource {
  return value === 'mic' || value === 'system' || value === 'mixed';
}

function readStoredSource(): LiveSource {
  if (typeof localStorage === 'undefined') return 'mic';
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isLiveSource(stored) ? stored : 'mic';
  } catch {
    return 'mic';
  }
}

export interface UseLiveSourceResult {
  source: LiveSource;
  setSource: (source: LiveSource) => void;
  systemSupported: boolean;
}

export function useLiveSource(): UseLiveSourceResult {
  const systemSupported = isSystemAudioCaptureSupported();
  const [source, setSourceState] = useState<LiveSource>(() => {
    const stored = readStoredSource();
    return !systemSupported && stored !== 'mic' ? 'mic' : stored;
  });

  const setSource = useCallback(
    (next: LiveSource) => {
      if (!systemSupported && next !== 'mic') return;
      setSourceState(next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore unavailable storage (private mode, etc.)
      }
    },
    [systemSupported],
  );

  return { source, setSource, systemSupported };
}
