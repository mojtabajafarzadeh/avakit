// Typed wrapper around the host REST API (same origin). The session token is read from
// `?token=` on first load, stored in sessionStorage and sent as `X-Avakit-Token`.
const TOKEN_KEY = 'avakit_token';

export function getToken(): string | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('token');
  if (fromUrl) {
    sessionStorage.setItem(TOKEN_KEY, fromUrl);
    return fromUrl;
  }
  return sessionStorage.getItem(TOKEN_KEY);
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

export function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const token = getToken();
  const q = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${proto}://${window.location.host}/ws${q}`;
}
