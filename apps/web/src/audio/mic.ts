// Browser live audio capture (microphone and/or system/tab audio) with AudioWorklet,
// sending raw f32le mono PCM. Works on http://localhost (Secure Context) per PLAN §5;
// no native audio library is used.

export type LiveSource = 'mic' | 'system' | 'mixed';

// Worklet source kept as a string and loaded through a Blob URL (no separate build step).
// Stereo/multi-channel inputs (system/tab audio) are averaged down to mono before emission.
const WORKLET_SOURCE = `
class AvakitCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(1024);
    this.len = 0;
  }
  push(sample) {
    this.buf[this.len++] = sample;
    if (this.len >= this.buf.length) {
      this.port.postMessage(this.buf.slice(0));
      this.len = 0;
    }
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channels = input.length;
    const frames = input[0].length;
    if (channels === 1) {
      const ch = input[0];
      for (let i = 0; i < frames; i++) this.push(ch[i]);
      return true;
    }
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        const ch = input[c];
        if (ch) sum += ch[i];
      }
      this.push(sum / channels);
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

export interface LiveAudioInput {
  source: LiveSource;
  micStream: MediaStream | null;
  systemStream: MediaStream | null;
  /** Stop all acquired media tracks (idempotent). */
  stop: () => void;
}

export interface LiveCaptureOptions {
  targetRate: number;
  onSamples: (pcmF32le: ArrayBuffer) => void;
  onError?: (message: string) => void;
}

export interface LiveCapture {
  stop: () => Promise<void>;
  sourceRate: number;
  targetRate: number;
}

/** True when the browser exposes screen/tab audio capture (Chrome/Edge desktop). */
export function isSystemAudioCaptureSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  );
}

function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignore
    }
  }
}

function buildLiveInput(
  source: LiveSource,
  micStream: MediaStream | null,
  systemStream: MediaStream | null,
): LiveAudioInput {
  let stopped = false;
  return {
    source,
    micStream,
    systemStream,
    stop: () => {
      if (stopped) return;
      stopped = true;
      stopMediaStream(micStream);
      stopMediaStream(systemStream);
    },
  };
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

async function acquireMicStream(deviceLabel?: string): Promise<MediaStream> {
  if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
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
    throw new Error(
      `دسترسی به میکروفون رد شد یا در دسترس نیست: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  // If a device label preference is set, re-open the matching device now that labels are known.
  if (deviceLabel) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const match = devices.find((d) => d.kind === 'audioinput' && d.label === deviceLabel);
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
        stopMediaStream(stream);
        stream = preferred;
      }
    } catch {
      // keep the first stream
    }
  }
  return stream;
}

async function acquireSystemStream(): Promise<MediaStream> {
  if (!isSystemAudioCaptureSupported()) {
    throw new Error(
      'ضبط صدای سیستم در این مرورگر پشتیبانی نمی‌شود؛ از Chrome یا Edge نسخهٔ دسکتاپ استفاده کنید.',
    );
  }
  // Video is requested because browsers reject getDisplayMedia({ audio: true }) without a
  // video track. The video track is kept alive (but not recorded or displayed) until the
  // session ends: stopping it in some browsers also stops the captured audio track.
  const constraints = {
    video: true,
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    systemAudio: 'include',
    windowAudio: 'system',
    suppressLocalAudioPlayback: false,
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(
      constraints as unknown as DisplayMediaStreamOptions,
    );
  } catch (e) {
    throw new Error(
      `اشتراک صدای سیستم لغو شد یا در دسترس نیست: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  if (stream.getAudioTracks().length === 0) {
    stopMediaStream(stream);
    throw new Error(
      'در پنجرهٔ اشتراک مرورگر، تب ویدیوکال (یا صفحه) را انتخاب کنید و گزینهٔ «اشتراک صدا / Share audio» را روشن کنید.',
    );
  }
  return stream;
}

/**
 * Acquire the requested source(s) from a user gesture. Both getUserMedia and getDisplayMedia
 * are invoked synchronously before the first await so browser activation requirements are met.
 */
export function acquireLiveAudio(
  source: LiveSource = 'mic',
  deviceLabel?: string,
): Promise<LiveAudioInput> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
    return Promise.reject(
      new Error('دسترسی به ورودی صوتی در این مرورگر یا این زمینه (غیر localhost) در دسترس نیست.'),
    );
  }
  if (source === 'system') {
    return acquireSystemStream().then((systemStream) =>
      buildLiveInput('system', null, systemStream),
    );
  }
  if (source === 'mixed') {
    const systemPromise = acquireSystemStream();
    const micPromise = acquireMicStream(deviceLabel);
    return Promise.all([micPromise, systemPromise])
      .then(([micStream, systemStream]) => buildLiveInput('mixed', micStream, systemStream))
      .catch((err) => {
        // If one source resolved after the other failed, release it instead of leaking tracks.
        void micPromise.then(stopMediaStream).catch(() => undefined);
        void systemPromise.then(stopMediaStream).catch(() => undefined);
        throw err;
      });
  }
  return acquireMicStream(deviceLabel).then((micStream) =>
    buildLiveInput('mic', micStream, null),
  );
}

export async function startLiveCapture(
  input: LiveAudioInput,
  opts: LiveCaptureOptions,
): Promise<LiveCapture> {
  const streams: MediaStream[] = [];
  if (input.micStream) streams.push(input.micStream);
  if (input.systemStream) streams.push(input.systemStream);
  if (streams.length === 0) {
    throw new Error('هیچ جریان صوتی برای ضبط وجود ندارد.');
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

  let stopped = false;
  let workletNode: AudioWorkletNode | null = null;
  let procNode: ScriptProcessorNode | null = null;
  const sourceNodes: MediaStreamAudioSourceNode[] = [];
  const gainNodes: GainNode[] = [];

  const emit = (samples: Float32Array) => {
    if (stopped) return;
    const out = resampler ? resampler.push(samples) : samples;
    if (out.length === 0) return;
    opts.onSamples(encodeF32le(out));
  };

  const disconnectAll = () => {
    try {
      if (workletNode) {
        workletNode.port.onmessage = null;
        workletNode.disconnect();
      }
      if (procNode) {
        procNode.onaudioprocess = null;
        procNode.disconnect();
      }
      for (const gain of gainNodes) gain.disconnect();
      for (const src of sourceNodes) src.disconnect();
    } catch {
      // ignore
    }
  };

  try {
    let workletLoaded = false;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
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

    // Mix multiple sources (microphone + system) in one AudioContext. Each source is halved
    // when mixed so the summed signal is their average and cannot clip.
    const gainValue = streams.length > 1 ? 0.5 : 1;
    for (const stream of streams) {
      const src = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = gainValue;
      src.connect(gain);
      sourceNodes.push(src);
      gainNodes.push(gain);
    }

    if (workletLoaded) {
      workletNode = new AudioWorkletNode(ctx, 'avakit-capture');
      workletNode.port.onmessage = (e: MessageEvent) => {
        const data = e.data as Float32Array;
        emit(data instanceof Float32Array ? data : new Float32Array(data));
      };
      for (const gain of gainNodes) gain.connect(workletNode);
      // connect to destination so the graph is pulled (output is silent: no outputs used)
      workletNode.connect(ctx.destination);
    } else {
      // Fallback: ScriptProcessor with manual multi-channel averaging to mono.
      procNode = ctx.createScriptProcessor(1024, input.source === 'mic' ? 1 : 2, 1);
      procNode.onaudioprocess = (e: AudioProcessingEvent) => {
        const buf = e.inputBuffer;
        const frames = buf.length;
        const channels = buf.numberOfChannels;
        const mono = new Float32Array(frames);
        for (let c = 0; c < channels; c++) {
          const data = buf.getChannelData(c);
          for (let i = 0; i < frames; i++) mono[i] += data[i];
        }
        if (channels > 1) {
          for (let i = 0; i < frames; i++) mono[i] /= channels;
        }
        emit(mono);
      };
      for (const gain of gainNodes) gain.connect(procNode);
      procNode.connect(ctx.destination);
    }

    try {
      if (ctx.state === 'suspended') await ctx.resume();
    } catch (e) {
      opts.onError?.(e instanceof Error ? e.message : String(e));
    }
  } catch (e) {
    disconnectAll();
    try {
      await ctx.close();
    } catch {
      // ignore
    }
    input.stop();
    throw e;
  }

  return {
    sourceRate,
    targetRate,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      disconnectAll();
      input.stop();
      try {
        await ctx.close();
      } catch {
        // ignore
      }
    },
  };
}
