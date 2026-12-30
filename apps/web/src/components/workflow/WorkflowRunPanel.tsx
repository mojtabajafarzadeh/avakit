// Run panel for the graph workflow: one independent required field per connected input-node port
// (text, file upload or Library artifact) plus legacy unwired engine ports, start/cancel
// controls, latest run status and output-node results with previews/downloads.
import { useMemo, useState } from 'react';
import LibraryPicker from '../LibraryPicker';
import OutputResultView from './OutputResultView';
import { useUpload } from '../../hooks/useUpload';
import { statusBadge, statusLabel } from '../../lib/format';
import {
  AUDIO_FILE_ACCEPT,
  IMAGE_FILE_ACCEPT,
  IMAGE_OR_PDF_FILE_ACCEPT,
} from '../../lib/params';
import {
  connectedInputNodePorts,
  libraryKindsForPort,
  missingRequiredInputs,
  nodeLabel,
  portInputMode,
  typeLabel,
  type MissingInputPort,
  type PortMode,
  type WorkflowPort,
} from '../../lib/workflow';
import type { PipelineRunInput } from '../../api/pipelines';
import type {
  ArtifactSummary,
  EngineDescriptor,
  PipelineEdge,
  PipelineNode,
  PipelineRun,
  Upload,
} from '../../types/api';

const FILE_ACCEPT: Record<PortMode, string> = {
  text: '',
  audio: AUDIO_FILE_ACCEPT,
  image: IMAGE_FILE_ACCEPT,
  image_pdf: IMAGE_OR_PDF_FILE_ACCEPT,
  pdf: '.pdf,application/pdf',
};

const MODE_LABEL: Record<PortMode, string> = {
  text: 'متن',
  audio: 'فایل صوتی',
  image: 'تصویر',
  image_pdf: 'تصویر یا PDF',
  pdf: 'فایل PDF',
};

function inputTypeFor(mode: PortMode): PipelineRunInput['type'] {
  if (mode === 'text') return 'text';
  if (mode === 'audio') return 'audio';
  return 'file';
}

interface PortInputRowProps {
  node: PipelineNode;
  port: WorkflowPort;
  disabled: boolean;
  onChange: (input: PipelineRunInput | null) => void;
}

function PortInputRow({ node, port, disabled, onChange }: PortInputRowProps) {
  const mode = portInputMode(node, port);
  const kinds = libraryKindsForPort(node, port);
  const upload = useUpload();
  const [text, setText] = useState('');
  const [artifact, setArtifact] = useState<ArtifactSummary | null>(null);
  const [fileResetKey, setFileResetKey] = useState(0);

  function emitInput(
    nextText: string,
    nextArtifact: ArtifactSummary | null,
    nextUpload: Upload | null,
  ) {
    if (nextArtifact) {
      onChange({
        type: inputTypeFor(mode),
        artifact_id: nextArtifact.id,
        node_id: node.id,
        port: port.id,
      });
      return;
    }
    if (mode === 'text') {
      if (nextText.trim()) {
        onChange({
          type: 'text',
          text: nextText,
          lang: 'fa',
          node_id: node.id,
          port: port.id,
        });
      } else {
        onChange(null);
      }
      return;
    }
    if (nextUpload) {
      onChange({
        type: inputTypeFor(mode),
        upload_id: nextUpload.id,
        node_id: node.id,
        port: port.id,
      });
      return;
    }
    onChange(null);
  }

  const libraryPicker = (
    <LibraryPicker
      kinds={kinds}
      selected={artifact}
      disabled={disabled || upload.uploading}
      onSelect={(a) => {
        setArtifact(a);
        upload.clear();
        setFileResetKey((k) => k + 1);
        emitInput(text, a, null);
      }}
    />
  );

  if (mode === 'text') {
    return (
      <div className="space-y-2">
        <label className="block text-xs text-slate-600">
          متن ورودی
          <textarea
            dir="auto"
            rows={3}
            value={text}
            disabled={disabled || !!artifact}
            onChange={(e) => {
              const next = e.target.value;
              setText(next);
              emitInput(next, artifact, upload.upload);
            }}
            placeholder="متن ورودی را اینجا بنویسید…"
            className="mt-1 w-full rounded border border-slate-300 p-2 text-sm disabled:bg-slate-100"
          />
        </label>
        {libraryPicker}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          key={fileResetKey}
          type="file"
          accept={FILE_ACCEPT[mode]}
          disabled={disabled || upload.uploading}
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            setArtifact(null);
            upload.clear();
            if (!file) {
              onChange(null);
              return;
            }
            void upload.select(file).then((up) => {
              if (up) emitInput(text, null, up);
              else onChange(null);
            });
          }}
          className="text-sm"
        />
        <span className="text-xs text-slate-500">({MODE_LABEL[mode]})</span>
        {upload.uploading && <span className="text-xs text-slate-500">در حال ارسال فایل…</span>}
        {upload.upload && (
          <span className="text-xs text-emerald-700">{upload.fileName} (آماده)</span>
        )}
        {upload.error && <span className="text-xs text-red-700">{upload.error}</span>}
      </div>
      {libraryPicker}
    </div>
  );
}

export interface WorkflowRunPanelProps {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  engines: EngineDescriptor[];
  run: PipelineRun | null;
  starting: boolean;
  cancelling: boolean;
  error?: string | null;
  onStart: (inputs: PipelineRunInput[]) => void;
  onCancel: () => void;
}

interface PortGroup {
  node: PipelineNode;
  items: MissingInputPort[];
}

function groupByNode(items: MissingInputPort[]): PortGroup[] {
  const order: string[] = [];
  const byNode = new Map<string, PortGroup>();
  for (const item of items) {
    let group = byNode.get(item.node.id);
    if (!group) {
      group = { node: item.node, items: [] };
      byNode.set(item.node.id, group);
      order.push(item.node.id);
    }
    group.items.push(item);
  }
  return order.map((id) => byNode.get(id) as PortGroup);
}

export default function WorkflowRunPanel({
  nodes,
  edges,
  engines,
  run,
  starting,
  cancelling,
  error,
  onStart,
  onCancel,
}: WorkflowRunPanelProps) {
  const flowInputs = useMemo(
    () => connectedInputNodePorts(nodes, edges, engines),
    [nodes, edges, engines],
  );
  const engineMissing = useMemo(
    () => missingRequiredInputs(nodes, edges, engines),
    [nodes, edges, engines],
  );
  const flowGroups = useMemo(() => groupByNode(flowInputs), [flowInputs]);
  const engineGroups = useMemo(() => groupByNode(engineMissing), [engineMissing]);

  const [drafts, setDrafts] = useState<Record<string, PipelineRunInput | null>>({});
  const [validationError, setValidationError] = useState<string | null>(null);

  const busy = !!run && !['done', 'error', 'cancelled'].includes(run.status);
  const disabled = starting || busy;
  const errorNode =
    run?.error_node_id ? (nodes.find((n) => n.id === run.error_node_id) ?? null) : null;
  const requiredCount = flowInputs.length + engineMissing.length;

  function setDraft(key: string, input: PipelineRunInput | null) {
    setDrafts((prev) => ({ ...prev, [key]: input }));
    setValidationError(null);
  }

  function handleStart() {
    for (const item of flowInputs) {
      if (!drafts[item.key]) {
        setValidationError(
          `برای پورت «${item.port.label}» نود «${nodeLabel(item.node, engines)}» ورودی را وارد کنید یا از کتابخانه انتخاب کنید.`,
        );
        return;
      }
    }
    for (const group of engineGroups) {
      const filled = group.items.some((item) => !!drafts[item.key]);
      if (!filled) {
        const first = group.items[0];
        setValidationError(
          `برای نود «${nodeLabel(group.node, engines)}» ورودی «${first.port.label}» را وارد کنید یا از کتابخانه انتخاب کنید.`,
        );
        return;
      }
    }
    const inputs: PipelineRunInput[] = [];
    for (const item of flowInputs) {
      const input = drafts[item.key];
      if (input) inputs.push(input);
    }
    for (const item of engineMissing) {
      const input = drafts[item.key];
      if (input) inputs.push(input);
    }
    setValidationError(null);
    onStart(inputs);
  }

  const outputResults = run?.outputs ?? [];

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">ورودی اجرا</h3>
        {requiredCount > 0 && (
          <span className="text-xs text-slate-500">{requiredCount} ورودی لازم</span>
        )}
      </div>

      {flowGroups.length === 0 && engineGroups.length === 0 ? (
        <p className="text-xs text-slate-500">
          همهٔ ورودی‌های اجباری از طریق سیم یا نودهای ورودی تأمین شده‌اند؛ می‌توانید ورک‌فلو را
          اجرا کنید.
        </p>
      ) : (
        <div className="space-y-3">
          {flowGroups.map((group) => (
            <div
              key={group.node.id}
              className="rounded-lg border border-sky-300 bg-sky-50/60 p-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-sky-950">
                  {nodeLabel(group.node, engines)}
                </span>
                <span className="font-mono text-sky-700" dir="ltr">
                  {group.node.id}
                </span>
              </div>
              <div className="mt-3 space-y-4">
                {group.items.map((item) => (
                  <div key={item.key}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-sky-900">
                      <span className="font-medium">پورت «{item.port.label}»</span>
                      <span className="rounded bg-white px-1 py-0.5 font-mono text-[10px]" dir="ltr">
                        {item.port.id}
                      </span>
                      <span className="text-[10px] text-sky-700">
                        ({typeLabel(item.port.type)})
                      </span>
                    </div>
                    <PortInputRow
                      node={group.node}
                      port={item.port}
                      disabled={disabled}
                      onChange={(input) => setDraft(item.key, input)}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}

          {engineGroups.map((group) => (
            <div key={group.node.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-slate-800">
                  {nodeLabel(group.node, engines)}
                </span>
                <span className="font-mono text-slate-400" dir="ltr">
                  {group.node.id}
                </span>
                {group.items.length > 1 && (
                  <span className="text-slate-500">
                    حداقل یکی از ورودی‌های این نود را پر کنید.
                  </span>
                )}
              </div>
              <div className="mt-3 space-y-4">
                {group.items.map((item) => (
                  <div key={item.key}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      <span>پورت «{item.port.label}»</span>
                      <span
                        className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]"
                        dir="ltr"
                      >
                        {item.port.id}
                      </span>
                    </div>
                    <PortInputRow
                      node={group.node}
                      port={item.port}
                      disabled={disabled}
                      onChange={(input) => setDraft(item.key, input)}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={handleStart}
          className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {starting ? 'در حال شروع…' : busy ? 'در حال اجرا…' : 'اجرای ورک‌فلو'}
        </button>
        {busy && (
          <button
            type="button"
            disabled={cancelling}
            onClick={onCancel}
            className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:border-red-600 disabled:opacity-50"
          >
            {cancelling ? 'در حال لغو…' : 'لغو اجرا'}
          </button>
        )}
      </div>

      {(validationError || error) && (
        <div className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
          {validationError ?? error}
        </div>
      )}

      {run && (
        <div className="mt-4 rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold">وضعیت اجرا</h4>
            <span className={`rounded px-2 py-0.5 text-xs ${statusBadge(run.status)}`}>
              {statusLabel(run.status)}
            </span>
            <span className="font-mono text-[11px] text-slate-400" dir="ltr">
              {run.run_id.slice(0, 12)}
            </span>
          </div>
          {run.error_message && (
            <div className="mt-2 rounded border border-red-300 bg-red-50 p-2 text-xs text-red-700">
              {run.error_code}: {run.error_message}
              {run.error_node_id && (
                <span>
                  {' '}
                  (نود «{errorNode ? nodeLabel(errorNode, engines) : run.error_node_id}»)
                </span>
              )}
            </div>
          )}

          {outputResults.length > 0 && (
            <div className="mt-3 space-y-2">
              <h5 className="text-xs font-semibold text-slate-700">نتایج نودهای خروجی</h5>
              {outputResults.map((result) => {
                const outNode = nodes.find((n) => n.id === result.node_id) ?? null;
                const outPort = outNode?.ports?.find((p) => p.id === result.port) ?? null;
                const nodeName = outNode ? nodeLabel(outNode, engines) : result.node_id;
                const portName = outPort?.label || result.port;
                return (
                  <div
                    key={`${result.node_id}:${result.port}:${result.artifact_id}`}
                    className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-semibold text-emerald-950">{nodeName}</span>
                      <span className="text-emerald-800">· پورت «{portName}»</span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-emerald-800">
                        {typeLabel(result.type)}
                      </span>
                    </div>
                    <OutputResultView result={result} portLabel={portName} />
                  </div>
                );
              })}
            </div>
          )}

          {run.artifacts.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>Artifactهای ثبت‌شده در اجرا ({run.artifacts.length}):</span>
              {run.artifacts.map((id) => (
                <a
                  key={id}
                  href={`/library?artifact=${encodeURIComponent(id)}`}
                  className="font-mono text-sky-700 underline"
                  dir="ltr"
                >
                  {id.slice(0, 8)}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
