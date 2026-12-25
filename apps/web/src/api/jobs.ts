import { apiFetch, wsUrl } from './client';
import type { Job } from '../types/api';

export interface JobInput {
  type: 'text' | 'audio' | 'file';
  text?: string;
  path?: string;
  lang?: string;
  mime?: string;
}

export interface StartJobRequest {
  engine_id: string;
  model_id?: string | null;
  model_dir?: string | null;
  params?: Record<string, unknown>;
  inputs?: JobInput[];
}

export function startJob(req: StartJobRequest): Promise<Job> {
  return apiFetch<Job>('/api/jobs', { method: 'POST', body: JSON.stringify(req) });
}

export function getJob(id: string): Promise<Job> {
  return apiFetch<Job>(`/api/jobs/${encodeURIComponent(id)}`);
}

export function cancelJob(id: string): Promise<Job> {
  return apiFetch<Job>(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
}

export function listJobs(): Promise<{ jobs: Job[] }> {
  return apiFetch<{ jobs: Job[] }>('/api/jobs');
}

export interface JobEvent {
  event: string;
  job_id?: string;
  job?: Job;
  page?: number;
  page_count?: number;
  [key: string]: unknown;
}

export function subscribeJobEvents(onEvent: (ev: JobEvent) => void): () => void {
  const ws = new WebSocket(wsUrl());
  ws.onmessage = (e) => {
    try {
      onEvent(JSON.parse(e.data) as JobEvent);
    } catch {
      // ignore malformed event
    }
  };
  return () => ws.close();
}
