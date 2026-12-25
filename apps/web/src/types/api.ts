// DTOs mirroring the Python host pydantic models / dict shapes.
export interface EngineModelFile {
  name: string;
  url: string | null;
  sha256: string | null;
  size: number | null;
}

export interface EngineModel {
  id: string;
  default: boolean;
  license: string | null;
  commercial_use: boolean | null;
  files: EngineModelFile[];
}

export interface ParamSchema {
  type: 'integer' | 'number' | 'string' | 'boolean' | 'enum';
  default?: unknown;
  min?: number;
  max?: number;
  options?: unknown[];
  description?: string;
}

export interface EngineDescriptor {
  id: string;
  version: string;
  kind: 'stt' | 'tts' | 'denoise' | 'ocr';
  exec: string;
  accepts: { type: string; rate?: number; channels?: number }[];
  produces: string[];
  streaming: boolean;
  languages: string[];
  default_model: string | null;
  models: EngineModel[];
  params: Record<string, ParamSchema>;
  running?: boolean;
  loaded_model?: string | null;
}

export interface EnginesResponse {
  engines: EngineDescriptor[];
  errors: Record<string, string>;
}

export interface Job {
  id: string;
  engine_id: string;
  model_id: string | null;
  params: Record<string, unknown>;
  status: 'queued' | 'running' | 'done' | 'cancelled' | 'error';
  created_at: number;
  finished_at: number | null;
  text: string | null;
  partial: { committed: string; provisional: string };
  result: Record<string, unknown> | null;
  audio_rate: number | null;
  audio_samples: number;
  error_code: string | null;
  error_message: string | null;
  parent_id: string | null;
  artifact_id: string | null;
  artifact_ids: string[];
  artifact_error: string | null;
}

export interface Health {
  status: string;
  protocol: number;
  engines: string[];
}

export type ArtifactKind = 'audio' | 'text' | 'image' | 'pdf';

export interface ArtifactSummary {
  id: string;
  kind: ArtifactKind;
  path: string | null;
  meta: Record<string, unknown>;
  parent_id: string | null;
  engine_id: string | null;
  created_at: number;
  job_id: string | null;
  size_bytes: number | null;
  mime: string | null;
  valid: boolean;
  has_text: boolean;
  text?: string | null;
  text_preview: string | null;
}

export interface ArtifactDetail extends ArtifactSummary {
  children: ArtifactSummary[];
}

export interface ArtifactsResponse {
  artifacts: ArtifactSummary[];
  total: number;
}

export interface ArtifactTarget {
  id: string;
  kind: EngineDescriptor['kind'];
  default_model: string | null;
}

export interface ArtifactTargetsResponse {
  artifact_id: string;
  kind: ArtifactKind;
  targets: ArtifactTarget[];
}

export interface NotFoundError {
  detail: string;
}

export interface ModelFileStatus {
  name: string;
  present: boolean;
  verified: boolean;
  size: number | null;
  expected_size: number | null;
  expected_sha256: string | null;
  sha256: string | null;
  gz: boolean;
  partial_bytes: number;
  problem: string | null;
}

export interface ModelState {
  engine_id: string;
  model_id: string;
  state: string;
  total_bytes: number | null;
  downloaded_bytes: number | null;
  error: string | null;
  updated_at: number | null;
}

export interface ModelStatus {
  engine_id: string;
  model_id: string;
  name: string | null;
  default: boolean;
  installed: boolean;
  complete: boolean;
  license: string | null;
  commercial_use: boolean | null;
  dir: string;
  total_bytes: number;
  problem: string | null;
  files: ModelFileStatus[];
  kind?: EngineDescriptor['kind'];
  state: ModelState;
  active: boolean;
}

export interface ModelsResponse {
  engines: { id: string; kind: EngineDescriptor['kind']; version: string; languages: string[] }[];
  models: ModelStatus[];
}
