import { apiFetch, withToken } from './client';

export function uploadContentUrl(id: string): string {
  return `/api/uploads/${encodeURIComponent(id)}/content`;
}

export function uploadMediaUrl(id: string): string {
  return withToken(uploadContentUrl(id));
}

export function deleteUpload(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/uploads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
