// Engine manifest helpers: defaults, accepted input kinds, audio rate, file accept strings.
import type { EngineDescriptor, ParamSchema } from '../types/api';

export function defaultsForSchema(
  schema: Record<string, ParamSchema>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, s] of Object.entries(schema)) {
    if (s.default !== undefined) out[key] = s.default;
  }
  return out;
}

export function defaultParams(engine: EngineDescriptor | null | undefined): Record<string, unknown> {
  if (!engine) return {};
  return defaultsForSchema(engine.params);
}

/**
 * Params to show in the section page form: fields provided by the selected API model (manifest
 * `api_model.params`, e.g. base_url/model_name/api_key) are set by that model, not per job.
 */
export function engineFormParams(
  engine: EngineDescriptor | null | undefined,
  modelId: string,
): Record<string, ParamSchema> {
  if (!engine) return {};
  const api = engine.api_model;
  const model = engine.models.find((m) => m.id === modelId);
  if (!api || !model || model.source !== 'api') return engine.params;
  const hidden = new Set(api.params);
  const out: Record<string, ParamSchema> = {};
  for (const [key, schema] of Object.entries(engine.params)) {
    if (!hidden.has(key)) out[key] = schema;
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

/**
 * Values sent to PUT /api/engines/{id}/defaults: cleared numeric inputs are omitted (the
 * manifest default applies again), while string params keep their typed value (an emptied
 * prompt or API key is saved as "").
 */
export function cleanDefaultsParams(
  engine: EngineDescriptor | null | undefined,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    const schema = engine?.params[k];
    if (v === '' && schema && schema.type !== 'string') continue;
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

/** File names declared for one model of the engine (used to suggest values like voice presets). */
export function modelFileNames(
  engine: EngineDescriptor | null | undefined,
  modelId: string,
): string[] {
  const model = engine?.models.find((m) => m.id === modelId);
  return model ? model.files.map((f) => f.name) : [];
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
  if (schema.label) return schema.label;
  const labels: Record<string, string> = {
    threads: 'تعداد thread',
    beam: 'beam',
    language: 'زبان',
    voice: 'صدا',
    voice_variety: 'گونه/لهجه صدای پیش‌فرض',
    voice_clone: 'کپی صدا (voice cloning) از فایل صوتی',
    voice_consent: 'اجازه صاحب صدا را دارم',
    normalize: 'نرمال‌سازی متن فارسی',
    temp: 'دمای نمونه‌گیری (temp)',
    seed: 'seed',
    eos_threshold: 'آستانه توقف (EOS)',
    steps_after_eos: 'گام‌های پس از توقف',
    min_steps_before_eos: 'حداقل گام پیش از توقف',
    max_steps: 'حداکثر گام‌های تولید',
    chunk_frames: 'اندازه قطعه خروجی (فریم)',
    q8_flow: 'کوانتایز q8 شبکه flow',
    decode_rtf: 'نسبت زمان بازرمزگشایی (decode_rtf)',
    mode: 'حالت',
    attenuation_limit_db: 'محدودیت تضعیف (dB)',
    single: 'حالت تک‌تشخیص (single)',
    reader: 'فایل خواننده (reader)',
    parallel: 'اجرای موازی مسیرهای تشخیص',
  };
  return labels[key] ?? schema.description ?? key;
}
