// DTOs mirroring the Python host pydantic models / dict shapes.
export interface EngineModelFile {
  name: string;
  url: string | null;
  sha256: string | null;
  size: number | null;
  git_sha1?: string | null;
  uncompressed_size?: number | null;
}

export interface EngineModelAddon {
  id: string;
  name: string;
  files: EngineModelFile[];
}

export interface EngineModel {
  id: string;
  default: boolean;
  license: string | null;
  commercial_use: boolean | null;
  files: EngineModelFile[];
  addons?: EngineModelAddon[];
  name?: string | null;
  description?: string | null;
  custom?: boolean;
  source?: string;
}

export interface ParamSchema {
  type: 'integer' | 'number' | 'string' | 'boolean' | 'enum';
  default?: unknown;
  min?: number;
  max?: number;
  options?: unknown[];
  /** Human labels for enum option values. */
  option_labels?: Record<string, string> | null;
  label?: string | null;
  description?: string;
  advanced?: boolean;
  /** Multi-line string params render as a full-width textarea. */
  multiline?: boolean;
  /** Secret string params render as a password input and are masked in job/artifact output. */
  secret?: boolean;
  /** Suggest values derived from the selected model's files (e.g. voice presets). */
  choices_from?: {
    from: 'model_files';
    prefix?: string;
    suffix?: string;
  } | null;
}

export interface ApiModelSchema {
  /** Manifest params that describe one API model (e.g. base_url, model_name, api_key). */
  params: string[];
  /** Fields that must be non-empty when defining an API model. */
  required: string[];
  /** Param used to suggest a model id when none is given. */
  id_from: string | null;
  /** Param shown as the model's source URL. */
  url_param: string | null;
}

export interface EngineDescriptor {
  id: string;
  version: string;
  kind: 'stt' | 'tts' | 'denoise' | 'ocr' | 'summarize' | 'translate';
  exec: string;
  accepts: { type: string; rate?: number; channels?: number; optional?: boolean }[];
  produces: string[];
  streaming: boolean;
  languages: string[];
  default_model: string | null;
  models: EngineModel[];
  params: Record<string, ParamSchema>;
  api_model?: ApiModelSchema | null;
  running?: boolean;
  loaded_model?: string | null;
}

export interface EnginesResponse {
  engines: EngineDescriptor[];
  errors: Record<string, string>;
}

export interface EngineDefaults {
  engine_id: string;
  values: Record<string, unknown>;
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

export interface ModelAddonStatus {
  id: string;
  name: string;
  installed: boolean;
  complete: boolean;
  total_bytes: number;
  problem: string | null;
  state: ModelState;
  active: boolean;
  files: ModelFileStatus[];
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
  addons?: ModelAddonStatus[];
  source: string;
  source_url: string | null;
  custom: boolean;
  api_config?: Record<string, unknown> | null;
  kind?: EngineDescriptor['kind'];
  state: ModelState;
  active: boolean;
}

export interface HfPreviewFile {
  name: string;
  size: number | null;
  sha256: string | null;
}

export interface HfPreview {
  repo: string;
  revision: string;
  commit: string;
  subdir: string;
  suggested_model_id: string;
  license: string | null;
  commercial_use: boolean | null;
  total_bytes: number;
  files: HfPreviewFile[];
}

export interface ModelsResponse {
  engines: { id: string; kind: EngineDescriptor['kind']; version: string; languages: string[] }[];
  models: ModelStatus[];
}

export interface Upload {
  id: string;
  name: string;
  path: string;
  size: number;
  content_type: string | null;
  created_at: number;
}

export interface RunningEngine {
  id: string;
  running: boolean;
  busy: boolean;
  model_id: string | null;
  model_dir: string | null;
  pid: number | null;
  idle_seconds: number | null;
}

export interface SettingSpec {
  type: 'integer' | 'number' | 'string' | 'boolean';
  min?: number;
  max?: number;
  default: unknown;
}

export interface SettingsSnapshot {
  values: Record<string, unknown>;
  schema: Record<string, SettingSpec>;
  data_dir: string;
  engines_dir: string;
  models_dir: string;
  artifacts_dir: string;
  logs_dir: string;
  uploads_dir: string;
  tmp_dir: string;
  db_path: string;
  host: string;
  port: number;
  running_engines: RunningEngine[];
  updated?: string[];
}

export interface SystemStatus {
  running_engines: RunningEngine[];
  jobs_active: number;
  jobs_limit: number;
  jobs_total: number;
  artifacts_total: number;
  pipelines_total: number;
  data_dir: string;
  pid: number;
}

export interface LogFile {
  name: string;
  size: number;
  modified_at: number;
}

export interface LogsResponse {
  dir: string;
  files: LogFile[];
}

export interface LogContent {
  name: string;
  tail: number;
  lines: string[];
  total_lines: number;
}

export interface PipelineStep {
  kind: EngineDescriptor['kind'];
  engine_id: string | null;
  model_id: string | null;
  params: Record<string, unknown>;
}

export interface PipelinePosition {
  x: number;
  y: number;
}

export type GraphNodeKind = EngineDescriptor['kind'] | 'input' | 'output';

export interface PipelinePort {
  id: string;
  label: string;
  type: ArtifactKind;
}

export interface PipelineNode {
  id: string;
  kind: GraphNodeKind;
  engine_id: string | null;
  model_id: string | null;
  params: Record<string, unknown>;
  position: PipelinePosition;
  label?: string | null;
  ports?: PipelinePort[];
}

export interface PipelineEdge {
  id: string;
  source: string;
  target: string;
  source_port: string;
  target_port: string;
}

export interface Pipeline {
  id: string;
  name: string;
  preset: boolean;
  steps: PipelineStep[];
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  created_at: number;
  updated_at: number;
}

export interface PipelineRunStep {
  index: number;
  node_id: string;
  kind: GraphNodeKind;
  engine_id: string | null;
  model_id: string | null;
  job_id: string | null;
  status: string;
  artifact_id: string | null;
  error_code: string | null;
  error_message: string | null;
  text?: string | null;
}

export interface PipelineRunOutput {
  node_id: string;
  port: string;
  type: ArtifactKind;
  artifact_id: string;
}

export interface PipelineRun {
  run_id: string;
  pipeline_id: string;
  pipeline_name: string;
  status: string;
  steps: PipelineRunStep[];
  job_ids: string[];
  artifacts: string[];
  outputs: PipelineRunOutput[];
  started_at: number | null;
  finished_at: number | null;
  cancel: boolean;
  current_job_id: string | null;
  error_step: number | null;
  error_node_id: string | null;
  error_code: string | null;
  error_message: string | null;
}

export interface OcrLine {
  box: [number, number, number, number];
  text: string;
  confidence?: number;
  page?: number;
}

export interface Pypdfium2Licenses {
  installed: boolean;
  version: string | null;
  license?: string | null;
  home_page?: string | null;
  note?: string;
  files: { name: string; size: number }[];
}

export interface NoticesResponse {
  notices_dir: string;
  has_notices_file: boolean;
  has_license_file: boolean;
  markdown: string;
  main_license_preview: string;
  components: Record<string, string>[];
  pypdfium2: Pypdfium2Licenses;
}

export interface NoticeFile {
  name: string;
  text: string;
  size: number;
}
