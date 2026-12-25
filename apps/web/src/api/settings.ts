import { apiFetch } from './client';
import type { LogsResponse, LogContent, SettingsSnapshot, SystemStatus } from '../types/api';

export function getSettings(): Promise<SettingsSnapshot> {
  return apiFetch<SettingsSnapshot>('/api/settings');
}

export function updateSettings(values: Record<string, unknown>): Promise<SettingsSnapshot> {
  return apiFetch<SettingsSnapshot>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({ values }),
  });
}

export function resetSettings(): Promise<SettingsSnapshot> {
  return apiFetch<SettingsSnapshot>('/api/settings/reset', { method: 'POST' });
}

export function getSystemStatus(): Promise<SystemStatus> {
  return apiFetch<SystemStatus>('/api/system/status');
}

export function listLogs(): Promise<LogsResponse> {
  return apiFetch<LogsResponse>('/api/logs');
}

export function readLog(name: string, tail = 200): Promise<LogContent> {
  return apiFetch<LogContent>(`/api/logs/${encodeURIComponent(name)}?tail=${tail}`);
}
