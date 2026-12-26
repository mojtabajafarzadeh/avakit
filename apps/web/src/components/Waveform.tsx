// Simple canvas waveform (min/max envelope per column). No external library.
import { useEffect, useRef } from 'react';

export interface WaveformProps {
  samples: Float32Array | null;
  height?: number;
  color?: string;
  label?: string;
  loading?: boolean;
  /** Sample rate of `samples`; shown as a duration when known. */
  rate?: number;
}

export default function Waveform({
  samples,
  height = 96,
  color = '#0ea5e9',
  label,
  loading,
  rate,
}: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const cssVar = (name: string, fallback: string) =>
        getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth || 600;
      canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
      canvas.height = Math.floor(height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssWidth, height);
      ctx.fillStyle = cssVar('--wave-bg', '#f8fafc');
      ctx.fillRect(0, 0, cssWidth, height);
      ctx.strokeStyle = cssVar('--wave-line', '#e2e8f0');
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(cssWidth, height / 2);
      ctx.stroke();
      if (!samples || samples.length === 0) return;
      const cols = Math.max(1, Math.floor(cssWidth));
      const step = samples.length / cols;
      ctx.fillStyle = color;
      for (let x = 0; x < cols; x++) {
        const start = Math.floor(x * step);
        const end = Math.min(samples.length, Math.max(start + 1, Math.floor((x + 1) * step)));
        let min = 1;
        let max = -1;
        // Cap work on very long signals by sampling within the column.
        const budget = 2000;
        const stride = Math.max(1, Math.floor((end - start) / budget));
        for (let i = start; i < end; i += stride) {
          const v = samples[i];
          if (v < min) min = v;
          if (v > max) max = v;
        }
        if (max < min) continue;
        const y1 = ((1 - max) * height) / 2;
        const y2 = ((1 - min) * height) / 2;
        ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
      }
    };
    draw();
    // Redraw with the current theme colors whenever `html` switches light/dark.
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [samples, height, color]);

  return (
    <div>
      {label && (
        <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
          <span>{label}</span>
          {samples && (
            <span dir="ltr">
              {samples.length.toLocaleString('en-US')} samples
              {samples.length > 0 && rate ? ` · ${(samples.length / rate).toFixed(2)} s` : ''}
            </span>
          )}
        </div>
      )}
      <div
        className="relative w-full overflow-hidden rounded border border-slate-200"
        style={{ height }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height }} />
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-xs text-slate-500">
            در حال خواندن موج صوتی…
          </div>
        )}
      </div>
    </div>
  );
}
