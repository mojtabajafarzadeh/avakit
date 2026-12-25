import { apiFetch, withToken } from './client';
import type {
  ArtifactDetail,
  ArtifactSummary,
  ArtifactsResponse,
  ArtifactTargetsResponse,
  ArtifactKind,
  Job,
} from '../types/api';

export function listArtifacts(opts: { kind?: ArtifactKind; limit?: number; offset?: number } = {}): Promise<ArtifactsResponse> {
  const q = new URLSearchParams();
  if (opts.kind) q.set('kind', opts.kind);
  if (opts.limit !== undefined) q.set('limit', String(opts.limit));
  if (opts.offset !== undefined) q.set('offset', String(opts.offset));
  const qs = q.toString();
  return apiFetch<ArtifactsResponse>(`/api/artifacts${qs ? `?${qs}` : ''}`);
}

export function getArtifact(id: string): Promise<ArtifactDetail> {
  return apiFetch<ArtifactDetail>(`/api/artifacts/${encodeURIComponent(id)}`);
}

export function getArtifactChain(id: string): Promise<{ chain: ArtifactSummary[] }> {
  return apiFetch<{ chain: ArtifactSummary[] }>(`/api/artifacts/${encodeURIComponent(id)}/chain`);
}

export function deleteArtifact(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/artifacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getArtifactTargets(id: string): Promise<ArtifactTargetsResponse> {
  return apiFetch<ArtifactTargetsResponse>(`/api/artifact-targets/${encodeURIComponent(id)}`);
}

export function sendArtifact(
  id: string,
  req: { engine_id: string; model_id?: string | null; model_dir?: string | null; params?: Record<string, unknown> },
): Promise<Job> {
  return apiFetch<Job>(`/api/artifacts/${encodeURIComponent(id)}/send`, {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function artifactContentUrl(id: string, download = false): string {
  return `/api/artifacts/${encodeURIComponent(id)}/content${download ? '?download=true' : ''}`;
}

/** URL for <audio>/<img>/<iframe>/download links (carries ?token=). */
export function artifactMediaUrl(id: string, download = false): string {
  return withToken(artifactContentUrl(id, download));
}
