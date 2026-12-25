// Engine manifest helpers: defaults, accepted input kinds, audio rate, file accept strings.
import type { EngineDescriptor, ParamSchema } from '../types/api';

export function defaultParams(engine: EngineDescriptor | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!engine) return out;
  for (const [key, schema] of Object.entries(engine.params)) {
    if (schema.default !== undefined) out[key] = schema.default;
  }
  return out;
}

/** Drop empty strings (cleared number inputs) so the host uses the manifest default. */
export function cleanParams(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === '' || v === undefined || v === null) continue;
    out[k] = v;
  }
  return out;
}

export function engineAudioRate(engine: EngineDescriptor | null | undefined): number {
  if (!engine) return 16000;
  const a = engine.accepts.find((x) => x.type === 'audio' && typeof x.rate === 'number');
  return typeof a?.rate === 'number' ? a.rate : 16000;
}

export function engineAcceptsTypes(engine: EngineDescriptor | null | undefined): string[] {
  return engine ? engine.accepts.map((a) => a.type) : [];
}

export const AUDIO_FILE_ACCEPT = '.wav,.mp3,.ogg,.opus,.flac,.m4a,.aac,.webm,audio/*';
export const IMAGE_OR_PDF_FILE_ACCEPT = '.png,.jpg,.jpeg,.webp,.tiff,.tif,.pdf,image/*,application/pdf';
export const IMAGE_FILE_ACCEPT = '.png,.jpg,.jpeg,.webp,.tiff,.tif,image/*';

export function isAudioExt(name: string): boolean {
  return /\.(wav|mp3|ogg|opus|flac|m4a|aac|webm)$/i.test(name);
}

export function isImageExt(name: string): boolean {
  return /\.(png|jpe?g|webp|tiff?)$/i.test(name);
}

export function isPdfExt(name: string): boolean {
  return /\.pdf$/i.test(name);
}

export function paramLabel(key: string, schema: ParamSchema): string {
  const labels: Record<string, string> = {
    threads: 'تعداد thread',
    beam: 'beam',
    language: 'زبان',
    voice: 'صدا',
    voice_clone: 'کپی صدا (voice cloning) از فایل صوتی',
    voice_consent: 'اجازه صاحب صدا را دارم',
    temp: 'دمای نمونه‌گیری (temp)',
    seed: 'seed',
    mode: 'حالت',
    attenuation_limit_db: 'محدودیت تضعیف (dB)',
    single: 'حالت تک‌تشخیص (single)',
    reader: 'فایل خواننده (reader)',
  };
  return labels[key] ?? schema.description ?? key;
}
