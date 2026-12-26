// Display formatting helpers shared by all pages.
import type { ArtifactKind } from '../types/api';

export const KIND_LABELS: Record<string, string> = {
  stt: 'صدا به متن',
  tts: 'متن به صدا',
  denoise: 'نویز کنسلینگ',
  ocr: 'تصویر به متن',
};

export const ARTIFACT_KIND_LABELS: Record<ArtifactKind, string> = {
  audio: 'صدا',
  text: 'متن',
  image: 'تصویر',
  pdf: 'PDF',
};

export const ARTIFACT_KIND_BADGE: Record<ArtifactKind, string> = {
  audio: 'bg-sky-100 text-sky-800',
  text: 'bg-emerald-100 text-emerald-800',
  image: 'bg-violet-100 text-violet-800',
  pdf: 'bg-rose-100 text-rose-800',
};

export const STATUS_LABELS: Record<string, string> = {
  idle: 'آماده',
  queued: 'در صف',
  running: 'در حال اجرا',
  done: 'انجام شد',
  cancelled: 'لغو شد',
  error: 'خطا',
  pending: 'در انتظار',
  connecting: 'در حال اتصال',
  recording: 'در حال ضبط',
  finishing: 'در حال پایان',
  closed: 'پایان‌یافته',
};

export const STATUS_BADGE: Record<string, string> = {
  idle: 'bg-slate-100 text-slate-700',
  queued: 'bg-amber-100 text-amber-800',
  running: 'bg-sky-100 text-sky-800',
  done: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-slate-200 text-slate-700',
  error: 'bg-red-100 text-red-700',
  pending: 'bg-slate-100 text-slate-600',
  connecting: 'bg-amber-100 text-amber-800',
  recording: 'bg-red-100 text-red-700',
  finishing: 'bg-sky-100 text-sky-800',
  closed: 'bg-slate-100 text-slate-700',
};

export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind;
}

// Usage type of a model, derived from its license (`commercial_use` in the manifest/registry).
export type UsageType = 'commercial' | 'noncommercial' | 'unknown';

export const USAGE_ORDER: UsageType[] = ['commercial', 'noncommercial', 'unknown'];

export const USAGE_LABELS: Record<UsageType, string> = {
  commercial: 'قابل استفاده تجاری',
  noncommercial: 'فقط غیرتجاری',
  unknown: 'نوع استفاده نامشخص',
};

export const USAGE_SHORT_LABELS: Record<UsageType, string> = {
  commercial: 'تجاری',
  noncommercial: 'غیرتجاری',
  unknown: 'نامشخص',
};

export const USAGE_BADGE: Record<UsageType, string> = {
  commercial: 'bg-emerald-100 text-emerald-800',
  noncommercial: 'bg-amber-100 text-amber-900',
  unknown: 'bg-slate-200 text-slate-700',
};

export const USAGE_DOT: Record<UsageType, string> = {
  commercial: 'bg-emerald-500',
  noncommercial: 'bg-amber-500',
  unknown: 'bg-slate-400',
};

export function usageType(commercialUse: boolean | null | undefined): UsageType {
  if (commercialUse === true) return 'commercial';
  if (commercialUse === false) return 'noncommercial';
  return 'unknown';
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function statusBadge(status: string): string {
  return STATUS_BADGE[status] ?? 'bg-slate-100 text-slate-700';
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(epoch: number | null | undefined): string {
  if (!epoch) return '—';
  try {
    return new Date(epoch * 1000).toLocaleString('fa-IR');
  } catch {
    return String(epoch);
  }
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const ms = Math.floor((total - Math.floor(total)) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)} میلی‌ثانیه`;
  return `${(ms / 1000).toFixed(2)} ثانیه`;
}
