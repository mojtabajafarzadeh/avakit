// Browser microphone capture with getUserMedia + AudioWorklet, sending raw f32le mono PCM.
// Works on http://localhost (Secure Context) per PLAN §5; no native audio library is used.

// Worklet source kept as a string and loaded through a Blob URL (no separate build step).
const WORKLET_SOURCE = `
class AvakitCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(1024);
    this.len = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch = input[0];
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.len++] = ch[i];
      if (this.len >= this.buf.length) {
        this.port.postMessage(this.buf.slice(0));
        this.len = 0;
      }
    }
    return true;
  }
}
registerProcessor('avakit-capture', AvakitCaptureProcessor);
`;

export interface MicDevice {
  deviceId: string;
  label: string;
}

export interface MicCaptureOptions {
  targetRate: number;
  deviceLabel?: string;
  onSamples: (pcmF32le: ArrayBuffer) => void;
  onError?: (message: string) => void;
}

export interface MicCapture {
  stop: () => Promise<void>;
  sourceRate: number;
  targetRate: number;
}

/** Linear-interpolation streaming resampler (used when AudioContext cannot run at target rate). */
class StreamResampler {
  private ratio: number;
  private carry: Float32Array;
  private pos: number;
  private first: boolean;

  constructor(sourceRate: number, targetRate: number) {
    this.ratio = sourceRate / targetRate;
    this.carry = new Float32Array(0);
    this.pos = 0;
    this.first = true;
  }

  push(input: Float32Array): Float32Array {
    const buf = new Float32Array(this.carry.length + input.length);
    buf.set(this.carry, 0);
    buf.set(input, this.carry.length);
    const out: number[] = [];
    let p = this.pos;
    if (this.first) {
      this.first = false;
    }
    while (p + 1 < buf.length) {
      const i = Math.floor(p);
      const frac = p - i;
      out.push(buf[i] * (1 - frac) + buf[i + 1] * frac);
      p += this.ratio;
    }
    const consumed = Math.floor(p);
    this.carry = buf.slice(consumed);
    this.pos = p - consumed;
    return Float32Array.from(out);
  }
}

function encodeF32le(samples: Float32Array): ArrayBuffer {
  const buf = new ArrayBuffer(samples.length * 4);
  new DataView(buf).setFloat32(0, 0, true); // no-op to make the DataView used
  const view = new Float32Array(buf);
  view.set(samples);
  return buf;
}

export async function listMicDevices(): Promise<MicDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d) => ({ deviceId: d.deviceId, label: d.label || 'میکروفون' }));
  } catch {
    return [];
  }
}

export async function startMicCapture(opts: MicCaptureOptions): Promise<MicCapture> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'دسترسی به میکروفون در این مرورگر یا این زمینه (غیر localhost) در دسترس نیست.',
    );
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch (e) {
    throw new Error(`دسترسی به میکروفون رد شد یا در دسترس نیست: ${e instanceof Error ? e.message : String(e)}`);
  }
  // If a device label preference is set, re-open the matching device now that labels are known.
  if (opts.deviceLabel) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const match = devices.find((d) => d.kind === 'audioinput' && d.label === opts.deviceLabel);
      if (match) {
        // Open the preferred device before stopping the first stream: if opening it fails,
        // the catch below keeps a working stream instead of a stopped one.
        const preferred = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: { exact: match.deviceId },
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        for (const t of stream.getTracks()) t.stop();
        stream = preferred;
      }
    } catch {
      // keep the first stream
    }
  }

  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: opts.targetRate });
  } catch {
    ctx = new AudioContext();
  }
  const sourceRate = ctx.sampleRate;
  const targetRate = opts.targetRate;
  const resampler = sourceRate === targetRate ? null : new StreamResampler(sourceRate, targetRate);

  let workletLoaded = false;
  if (ctx.audioWorklet) {
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      workletLoaded = true;
    } catch {
      workletLoaded = false;
    }
  }

  const src = ctx.createMediaStreamSource(stream);
  let stopped = false;
  let procNode: ScriptProcessorNode | null = null;
  let workletNode: AudioWorkletNode | null = null;

  const emit = (samples: Float32Array) => {
    if (stopped) return;
    const out = resampler ? resampler.push(samples) : samples;
    if (out.length === 0) return;
    opts.onSamples(encodeF32le(out));
  };

  if (workletLoaded) {
    workletNode = new AudioWorkletNode(ctx, 'avakit-capture');
    workletNode.port.onmessage = (e: MessageEvent) => {
      const data = e.data as Float32Array;
      emit(data instanceof Float32Array ? data : new Float32Array(data));
    };
    src.connect(workletNode);
    // connect to destination so the graph is pulled (output is silent: no outputs used)
    workletNode.connect(ctx.destination);
  } else {
    procNode = ctx.createScriptProcessor(1024, 1, 1);
    procNode.onaudioprocess = (e: AudioProcessingEvent) => {
      emit(new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    src.connect(procNode);
    procNode.connect(ctx.destination);
  }

  try {
    if (ctx.state === 'suspended') await ctx.resume();
  } catch (e) {
    opts.onError?.(e instanceof Error ? e.message : String(e));
  }

  return {
    sourceRate,
    targetRate,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      try {
        if (workletNode) workletNode.disconnect();
        if (procNode) procNode.disconnect();
        src.disconnect();
      } catch {
        // ignore
      }
      for (const t of stream.getTracks()) t.stop();
      try {
        await ctx.close();
      } catch {
        // ignore
      }
    },
  };
}
