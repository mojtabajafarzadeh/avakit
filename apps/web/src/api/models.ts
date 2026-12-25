import { apiFetch, tokenHeaders } from './client';
import type { ModelStatus, ModelsResponse } from '../types/api';

export function listModels(): Promise<ModelsResponse> {
  return apiFetch<ModelsResponse>('/api/models');
}

export function getModel(engineId: string, modelId: string): Promise<ModelStatus> {
  return apiFetch<ModelStatus>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}`,
  );
}

export function downloadModel(
  engineId: string,
  modelId: string,
  file?: string | null,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/download`,
    { method: 'POST', body: JSON.stringify(file ? { file } : {}) },
  );
}

export function importModel(
  engineId: string,
  modelId: string,
  file: string,
  sourcePath: string,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/import`,
    { method: 'POST', body: JSON.stringify({ file, source_path: sourcePath }) },
  );
}

export function importModelZip(
  engineId: string,
  modelId: string,
  sourcePath: string,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/import-zip`,
    { method: 'POST', body: JSON.stringify({ source_path: sourcePath }) },
  );
}

async function postModelPackUpload(engineId: string, modelId: string, file: File): Promise<ModelStatus> {
  const form = new FormData();
  form.set('file', file, file.name);
  const res = await fetch(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/import-zip-upload`,
    { method: 'POST', body: form, headers: tokenHeaders() },
  );
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data ?? {}) as { code?: string; message?: string };
    throw new Error(d.message ?? res.statusText);
  }
  return data as ModelStatus;
}

export function importModelZipUpload(
  engineId: string,
  modelId: string,
  file: File,
): Promise<ModelStatus> {
  return postModelPackUpload(engineId, modelId, file);
}

export async function importModelUpload(
  engineId: string,
  modelId: string,
  file: File,
  fileName: string,
): Promise<ModelStatus> {
  const form = new FormData();
  form.set('name', fileName);
  form.set('file', file, file.name);
  const res = await fetch(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/import-upload`,
    { method: 'POST', body: form, headers: tokenHeaders() },
  );
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data ?? {}) as { code?: string; message?: string };
    throw new Error(d.message ?? res.statusText);
  }
  return data as ModelStatus;
}

