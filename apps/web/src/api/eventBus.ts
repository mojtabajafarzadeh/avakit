// Shared `/ws` event bus: one WebSocket for all UI subscribers, with automatic reconnect.
import { getToken, wsUrl } from './client';
import type { JobEvent } from './jobs';

type Listener = (ev: JobEvent) => void;
type StatusListener = (connected: boolean) => void;

const listeners = new Set<Listener>();
const statusListeners = new Set<StatusListener>();

let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let connected = false;
let openedOnce = false;

function notifyStatus(): void {
  for (const l of [...statusListeners]) l(connected);
}

function scheduleReconnect(): void {
  if (reconnectTimer !== null) return;
  if (listeners.size === 0 && statusListeners.size === 0) return;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    ensureSocket();
  }, 1500);
}

function ensureSocket(): void {
  if (!getToken()) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  let s: WebSocket;
  try {
    s = new WebSocket(wsUrl());
  } catch {
    scheduleReconnect();
    return;
  }
  socket = s;
  openedOnce = true;
  s.onopen = () => {
    if (socket !== s) return;
    connected = true;
    notifyStatus();
  };
  s.onclose = (e: CloseEvent) => {
    // A socket that was already replaced (e.g. by resetEventBus) must not clear the new one.
    if (socket !== s) return;
    connected = false;
    socket = null;
    notifyStatus();
    // 4401 = missing/invalid session token: do not hammer the server, wait for a new token.
    if (e.code === 4401 || !getToken()) return;
    scheduleReconnect();
  };
  s.onerror = () => {
    // onclose follows and triggers reconnect
  };
  s.onmessage = (e) => {
    let ev: JobEvent;
    try {
      ev = JSON.parse(String(e.data)) as JobEvent;
    } catch {
      return;
    }
    for (const l of [...listeners]) l(ev);
  };
}

/** Drop the current socket (e.g. after the token changed) so the next connection uses it. */
export function resetEventBus(): void {
  if (socket) {
    const s = socket;
    socket = null;
    try {
      s.close();
    } catch {
      // ignore
    }
  }
  connected = false;
  openedOnce = false;
  notifyStatus();
  scheduleReconnect();
}

export function subscribeEvents(listener: Listener): () => void {
  listeners.add(listener);
  ensureSocket();
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeConnection(listener: StatusListener): () => void {
  statusListeners.add(listener);
  ensureSocket();
  return () => {
    statusListeners.delete(listener);
  };
}

export function isEventBusConnected(): boolean {
  return connected;
}

export function eventBusWasOpened(): boolean {
  return openedOnce;
}
