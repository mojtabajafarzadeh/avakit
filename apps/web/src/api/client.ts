// Typed wrapper around the host REST API (same origin). The session token is read from
// `?token=` or `#token=` on first load, stored in sessionStorage and sent as `X-Avakit-Token`.
import type { Upload } from '../types/api';

const TOKEN_KEY = 'avakit_token';

function readInitialToken(): string | null {
  try {
    const hash = window.location.hash;
    if (hash.startsWith('#token=')) {
      const fromHash = decodeURIComponent(hash.slice('#token='.length));
      if (fromHash) {
        sessionStorage.setItem(TOKEN_KEY, fromHash);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        return fromHash;
      }
    }
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get('token');
    if (fromUrl) {
      sessionStorage.setItem(TOKEN_KEY, fromUrl);
      url.searchParams.delete('token');
      const qs = url.searchParams.toString();
      window.history.replaceState(null, '', url.pathname + (qs ? `?${qs}` : '') + url.hash);
      return fromUrl;
    }
  } catch {
    // sessionStorage / history may be unavailable
  }
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let currentToken: string | null = typeof window !== 'undefined' ? readInitialToken() : null;

export function getToken(): string | null {
  return currentToken;
}

export function saveToken(token: string): void {
  currentToken = token.trim();
  try {
    sessionStorage.setItem(TOKEN_KEY, currentToken);
  } catch {
    // ignore
  }
}

export function clearToken(): void {
  currentToken = null;
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('X-Avakit-Token', token);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data ?? {}) as { code?: string; message?: string };
    throw new ApiError(res.status, d.code ?? 'http_error', d.message ?? res.statusText);
  }
  return data as T;
}

export function tokenHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { 'X-Avakit-Token': token } : {};
}

/** Append the session token to a URL used by <audio>/<img>/<iframe>/<a download>. */
export function withToken(url: string): string {
  if (/[?&]token=/.test(url)) return url;
  const token = getToken();
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

export function wsUrlFor(path: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const token = getToken();
  const q = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${proto}://${window.location.host}${path}${q}`;
}

export function wsUrl(): string {
  return wsUrlFor('/ws');
}

export async function uploadFile(file: File, mime?: string): Promise<Upload> {
  const form = new FormData();
  form.set('file', file, file.name);
  if (mime) form.set('mime', mime);
  const res = await fetch('/api/uploads', { method: 'POST', body: form, headers: tokenHeaders() });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data ?? {}) as { code?: string; message?: string };
    throw new ApiError(res.status, d.code ?? 'http_error', d.message ?? res.statusText);
  }
  return data as Upload;
}
