import { apiFetch } from './client';
import type { EngineDescriptor, EnginesResponse } from '../types/api';

export function listEngines(): Promise<EnginesResponse> {
  return apiFetch<EnginesResponse>('/api/engines');
}

export function getEngine(id: string): Promise<EngineDescriptor> {
  return apiFetch<EngineDescriptor>(`/api/engines/${encodeURIComponent(id)}`);
}

export function scanEngines(): Promise<EnginesResponse> {
  return apiFetch<EnginesResponse>('/api/engines/scan', { method: 'POST' });
}
