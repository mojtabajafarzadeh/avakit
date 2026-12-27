import { apiFetch } from './client';
import type { EngineDefaults, EngineDescriptor, EnginesResponse } from '../types/api';

export function listEngines(): Promise<EnginesResponse> {
  return apiFetch<EnginesResponse>('/api/engines');
}

export function getEngine(id: string): Promise<EngineDescriptor> {
  return apiFetch<EngineDescriptor>(`/api/engines/${encodeURIComponent(id)}`);
}

export function scanEngines(): Promise<EnginesResponse> {
  return apiFetch<EnginesResponse>('/api/engines/scan', { method: 'POST' });
}

export function getEngineDefaults(id: string): Promise<EngineDefaults> {
  return apiFetch<EngineDefaults>(`/api/engines/${encodeURIComponent(id)}/defaults`);
}

export function saveEngineDefaults(
  id: string,
  values: Record<string, unknown>,
): Promise<EngineDefaults> {
  return apiFetch<EngineDefaults>(`/api/engines/${encodeURIComponent(id)}/defaults`, {
    method: 'PUT',
    body: JSON.stringify({ values }),
  });
}
