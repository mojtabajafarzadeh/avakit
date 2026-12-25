// Audio element wrapper for a Blob or URL. Object URLs are managed in an effect via refs
// (no state updates in effects).
import { useEffect, useRef } from 'react';

export interface AudioPlayerProps {
  src: Blob | string | null;
  label?: string;
  autoPlay?: boolean;
}

export default function AudioPlayer({ src, label, autoPlay }: AudioPlayerProps) {
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let url: string | null = null;
    if (src instanceof Blob) {
      url = URL.createObjectURL(src);
      el.src = url;
    } else if (src) {
      el.src = src;
    } else {
      el.removeAttribute('src');
    }
    if (src && autoPlay) {
      void el.play().catch(() => undefined);
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, autoPlay]);

  if (!src) return null;
  return (
    <div>
      {label && <div className="mb-1 text-xs text-slate-500">{label}</div>}
      <audio ref={ref} controls className="w-full" />
    </div>
  );
}
