import { apiFetch } from './client';
import type { EngineDescriptor, Pipeline, PipelineEdge, PipelineNode, PipelineRun } from '../types/api';
import type { JobInput } from './jobs';

export interface PipelineStepInput {
  kind: EngineDescriptor['kind'];
  engine_id?: string | null;
  model_id?: string | null;
  params?: Record<string, unknown>;
}

export interface PipelineRunInput extends JobInput {
  node_id?: string | null;
  port?: string | null;
}

export function listPipelines(): Promise<{ pipelines: Pipeline[] }> {
  return apiFetch<{ pipelines: Pipeline[] }>('/api/pipelines');
}

export function createPipeline(
  name: string,
  nodes: PipelineNode[],
  edges: PipelineEdge[],
): Promise<Pipeline> {
  return apiFetch<Pipeline>('/api/pipelines', {
    method: 'POST',
    body: JSON.stringify({ name, nodes, edges }),
  });
}

export function updatePipeline(
  id: string,
  name: string,
  nodes: PipelineNode[],
  edges: PipelineEdge[],
): Promise<Pipeline> {
  return apiFetch<Pipeline>(`/api/pipelines/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ name, nodes, edges }),
  });
}

export function deletePipeline(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/pipelines/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function runPipeline(
  id: string,
  inputs: PipelineRunInput[],
  modelDir?: string | null,
): Promise<PipelineRun> {
  return apiFetch<PipelineRun>(`/api/pipelines/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    body: JSON.stringify({
      inputs,
      ...(modelDir ? { model_dir: modelDir } : {}),
    }),
  });
}

export function getPipelineRun(runId: string): Promise<PipelineRun> {
  return apiFetch<PipelineRun>(`/api/pipeline-runs/${encodeURIComponent(runId)}`);
}

export function cancelPipelineRun(runId: string): Promise<PipelineRun> {
  return apiFetch<PipelineRun>(`/api/pipeline-runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
  });
}
