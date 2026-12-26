import { useEffect, useState } from 'react';
import { getSettings } from '../api/settings';

export interface MicSettings {
  mic_device_label: string;
  mic_language: string;
}

const DEFAULTS: MicSettings = {
  mic_device_label: '',
  mic_language: 'fa',
};

/** Reads the browser-microphone preferences saved on the /settings page. */
export function useMicSettings(): MicSettings {
  const [s, setS] = useState<MicSettings>(DEFAULTS);
  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((snap) => {
        if (cancelled) return;
        const v = snap.values;
        setS({
          mic_device_label: String(v.mic_device_label ?? ''),
          mic_language: String(v.mic_language ?? 'fa'),
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return s;
}
