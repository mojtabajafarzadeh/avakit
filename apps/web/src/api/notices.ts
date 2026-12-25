import { apiFetch } from './client';
import type { NoticeFile, NoticesResponse } from '../types/api';

export function getNotices(): Promise<NoticesResponse> {
  return apiFetch<NoticesResponse>('/api/notices');
}

export function getNoticeFile(name: string): Promise<NoticeFile> {
  return apiFetch<NoticeFile>(`/api/notices/file?path=${encodeURIComponent(name)}`);
}
