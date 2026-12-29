// Audio helpers: base64 PCM16 decoding, WAV encoding/streaming playback (Web Audio) and
// decoding of an existing audio URL to mono samples for waveform drawing.

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function pcm16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const n = Math.floor(bytes.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lo = bytes[i * 2];
    const hi = bytes[i * 2 + 1];
    let v = lo | (hi << 8);
    if (v & 0x8000) v -= 0x10000;
    out[i] = v / 32768;
  }
  return out;
}

export function float32ToPcm16Bytes(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < samples.length; i++) {
    let v = samples[i];
    if (v > 1) v = 1;
    if (v < -1) v = -1;
    view.setInt16(i * 2, Math.round(v * 32767), true);
  }
  return out;
}

export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function encodeWavFromPcm16(
  pcmBytes: Uint8Array,
  rate: number,
  channels = 1,
  bits = 16,
): Blob {
  const dataSize = pcmBytes.length;
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, (rate * channels * bits) / 8, true);
  v.setUint16(32, (channels * bits) / 8, true);
  v.setUint16(34, bits, true);
  writeStr(36, 'data');
  v.setUint32(40, dataSize, true);
  return new Blob([header, pcmBytes.slice()], { type: 'audio/wav' });
}

/**
 * Plays streamed `job://audio` PCM16 chunks while a job is still generating (PLAN card 14:
 * playback starts before generation ends) and keeps all PCM for a final WAV Blob.
 */
export class StreamingWavPlayer {
  private ctx: AudioContext | null = null;
  private rate = 16000;
  private nextTime = 0;
  private sources: AudioBufferSourceNode[] = [];
  private chunks: Uint8Array[] = [];
  private received = 0;
  private muted = false;

  /** Create/resume the AudioContext from a user gesture so later chunks play immediately.
   *  Never blocks the caller: browsers that refuse to resume without a user activation keep
   *  the promise pending forever, and the job must still start (it then plays silently). */
  async unlock(rate = 16000): Promise<void> {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      this.rate = rate;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'suspended') return;
    try {
      await Promise.race([
        ctx.resume(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
      ]);
    } catch {
      // ignore
    }
  }

  push(pcm16B64: string, rate: number): void {
    const bytes = b64ToBytes(pcm16B64);
    this.chunks.push(bytes);
    this.received += bytes.length;
    if (rate) this.rate = rate;
    if (this.muted) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
    }
    const ctx = this.ctx;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const f32 = pcm16BytesToFloat32(bytes);
    if (f32.length === 0) return;
    const buf = ctx.createBuffer(1, f32.length, this.rate);
    buf.getChannelData(0).set(f32);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    const startAt = Math.max(this.nextTime, now + 0.03);
    src.start(startAt);
    this.nextTime = startAt + buf.duration;
    this.sources.push(src);
    src.onended = () => {
      this.sources = this.sources.filter((s) => s !== src);
    };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const s of this.sources) {
      try {
        s.disconnect();
      } catch {
        // ignore
      }
    }
    this.sources = [];
    if (muted) this.nextTime = 0;
  }

  get receivedBytes(): number {
    return this.received;
  }

  /** Full output so far as a WAV Blob (valid header with exact sizes). */
  wavBlob(): Blob | null {
    if (this.chunks.length === 0) return null;
    return encodeWavFromPcm16(concatBytes(this.chunks), this.rate);
  }

  stop(): void {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // ignore
      }
      try {
        s.disconnect();
      } catch {
        // ignore
      }
    }
    this.sources = [];
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => undefined);
    }
  }

  reset(): void {
    this.stop();
    this.chunks = [];
    this.received = 0;
    this.nextTime = 0;
    this.muted = false;
  }
}

/** Decode an audio URL to mono samples (for waveform drawing). Returns [] on failure. */
export async function decodeAudioUrlToMono(url: string): Promise<Float32Array> {
  try {
    const res = await fetch(url);
    if (!res.ok) return new Float32Array(0);
    const arr = await res.arrayBuffer();
    const OfflineCtor =
      window.OfflineAudioContext ??
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    const ctx = new OfflineCtor(1, 1, 44100);
    const buf = await ctx.decodeAudioData(arr);
    const ch = buf.numberOfChannels;
    const out = new Float32Array(buf.length);
    for (let c = 0; c < ch; c++) {
      const data = buf.getChannelData(c);
      for (let i = 0; i < data.length; i++) out[i] += data[i] / ch;
    }
    return out;
  } catch {
    return new Float32Array(0);
  }
}
