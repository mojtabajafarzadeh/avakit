import { apiFetch, withToken, wsUrl } from './client';
import type { Job } from '../types/api';

export interface JobInput {
  type?: 'text' | 'audio' | 'file' | 'live';
  text?: string;
  path?: string;
  artifact_id?: string;
  upload_id?: string;
  lang?: string;
  rate?: number;
  channels?: number;
  mime?: string;
}

export interface StartJobRequest {
  engine_id: string;
  model_id?: string | null;
  model_dir?: string | null;
  params?: Record<string, unknown>;
  inputs?: JobInput[];
  parent_id?: string | null;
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

export function jobExportUrl(jobId: string, format: 'txt' | 'json' | 'srt'): string {
  return withToken(`/api/jobs/${encodeURIComponent(jobId)}/export?format=${format}`);
}

export function jobAudioUrl(jobId: string): string {
  return withToken(`/api/jobs/${encodeURIComponent(jobId)}/audio.wav`);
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
