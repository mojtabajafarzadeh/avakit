import { apiFetch, tokenHeaders } from './client';
import type { HfPreview, ModelStatus, ModelsResponse } from '../types/api';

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




// ---------------------------------------------------------------- simple install (HF / zip)
export function previewHfModel(url: string): Promise<HfPreview> {
  return apiFetch<HfPreview>('/api/models/hf/preview', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export function installHfModel(
  url: string,
  engineId: string,
  modelId: string,
  name?: string | null,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>('/api/models/hf/install', {
    method: 'POST',
    body: JSON.stringify({
      url,
      engine_id: engineId,
      model_id: modelId,
      name: name ?? null,
    }),
  });
}

export async function installModelZipUpload(
  engineId: string,
  modelId: string | null,
  file: File,
  name?: string | null,
): Promise<ModelStatus> {
  const form = new FormData();
  form.set('file', file, file.name);
  form.set('engine_id', engineId);
  if (modelId) form.set('model_id', modelId);
  if (name) form.set('name', name);
  const res = await fetch('/api/models/install-zip-upload', {
    method: 'POST',
    body: form,
    headers: tokenHeaders(),
  });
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

export function installModelZipPath(
  engineId: string,
  modelId: string | null,
  sourcePath: string,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>('/api/models/install-zip', {
    method: 'POST',
    body: JSON.stringify({
      engine_id: engineId,
      model_id: modelId,
      source_path: sourcePath,
    }),
  });
}

export async function installModelFileUpload(
  engineId: string,
  modelId: string | null,
  file: File,
  name?: string | null,
): Promise<ModelStatus> {
  const form = new FormData();
  form.set('file', file, file.name);
  form.set('engine_id', engineId);
  if (modelId) form.set('model_id', modelId);
  if (name) form.set('name', name);
  const res = await fetch('/api/models/install-file-upload', {
    method: 'POST',
    body: form,
    headers: tokenHeaders(),
  });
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

export function installModelFilePath(
  engineId: string,
  modelId: string | null,
  sourcePath: string,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>('/api/models/install-file', {
    method: 'POST',
    body: JSON.stringify({
      engine_id: engineId,
      model_id: modelId,
      source_path: sourcePath,
    }),
  });
}

export function installApiModel(
  engineId: string,
  modelId: string | null,
  config: Record<string, unknown>,
  name?: string | null,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>('/api/models/install-api', {
    method: 'POST',
    body: JSON.stringify({
      engine_id: engineId,
      model_id: modelId,
      name: name ?? null,
      config,
    }),
  });
}

export function deleteInstalledModel(
  engineId: string,
  modelId: string,
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}`,
    { method: 'DELETE' },
  );
}

export function downloadModelAddon(
  engineId: string,
  modelId: string,
  addonId: string,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/addons/${encodeURIComponent(addonId)}/download`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function deleteModelAddon(
  engineId: string,
  modelId: string,
  addonId: string,
): Promise<ModelStatus> {
  return apiFetch<ModelStatus>(
    `/api/models/${encodeURIComponent(engineId)}/${encodeURIComponent(modelId)}/addons/${encodeURIComponent(addonId)}`,
    { method: 'DELETE' },
  );
}
