// Custom workflow node rendered on the @xyflow/react canvas for engine nodes, input nodes and
// output nodes. Ports come from manifests or endpoint port definitions; run status and output
// results are shown read-only in run mode.
import type { CSSProperties } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { kindLabel, statusBadge, statusLabel } from '../../lib/format';
import type {
  EngineDescriptor,
  PipelineNode,
  PipelineRunOutput,
  PipelineRunStep,
} from '../../types/api';
import { portInputMode, portsForNode, typeLabel } from '../../lib/workflow';
import OutputResultView from './OutputResultView';

export interface WorkflowNodeData extends Record<string, unknown> {
  node: PipelineNode;
  engines: EngineDescriptor[];
  mode: 'edit' | 'run';
  sources: Map<string, string>;
  targets: string[];
  outgoing: Map<string, string[]>;
  outputs: PipelineRunOutput[];
  runStep?: PipelineRunStep;
  onDelete?: (id: string) => void;
}

export type WorkflowFlowNode = Node<WorkflowNodeData, 'engine'>;

const KIND_ACCENT: Record<string, string> = {
  stt: 'border-l-4 border-l-sky-500',
  tts: 'border-l-4 border-l-violet-500',
  denoise: 'border-l-4 border-l-emerald-500',
  ocr: 'border-l-4 border-l-amber-500',
  summarize: 'border-l-4 border-l-blue-500',
  translate: 'border-l-4 border-l-teal-500',
};

const KIND_DOT: Record<string, string> = {
  stt: 'bg-sky-500',
  tts: 'bg-violet-500',
  denoise: 'bg-emerald-500',
  ocr: 'bg-amber-500',
  summarize: 'bg-blue-500',
  translate: 'bg-teal-500',
};

const STATUS_CLASS: Record<string, string> = {
  pending: 'border-slate-300',
  running: 'border-sky-500 ring-2 ring-sky-200',
  done: 'border-emerald-500',
  error: 'border-red-500',
  cancelled: 'border-amber-500',
  skipped: 'border-dashed border-slate-300 opacity-60',
};

const STATUS_RING: Record<string, string> = {
  pending: '',
  running: 'ring-2 ring-sky-300',
  done: 'ring-2 ring-emerald-300',
  error: 'ring-2 ring-red-300',
  cancelled: 'ring-2 ring-amber-300',
  skipped: 'ring-2 ring-slate-200 opacity-70',
};

function portColor(type: string | null): string {
  if (type === 'audio') return '#0ea5e9';
  if (type === 'text') return '#10b981';
  if (type === 'image') return '#8b5cf6';
  if (type === 'pdf') return '#f43f5e';
  return '#64748b';
}

function handleStyle(type: string | null, side: 'left' | 'right'): CSSProperties {
  return {
    ...(side === 'left' ? { left: -6 } : { right: -6 }),
    top: '50%',
    transform: 'translateY(-50%)',
    width: 11,
    height: 11,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: portColor(type),
    borderColor: 'var(--app-bg)',
    borderWidth: 2,
  };
}

function RunError({ runStep }: { runStep?: PipelineRunStep }) {
  if (!runStep?.error_code && !runStep?.error_message) return null;
  return (
    <div className="rounded border border-red-200 bg-red-50 p-1.5 text-[10px] text-red-700">
      {runStep.error_code}: {runStep.error_message ?? ''}
    </div>
  );
}

export default function EngineNode({ id, data, selected }: NodeProps<WorkflowFlowNode>) {
  const { node, engines, mode, runStep } = data;
  const ports = portsForNode(node, engines);
  const status = runStep?.status ?? 'pending';
  const isRun = mode === 'run';

  if (node.kind === 'input') {
    const title = node.label?.trim() || 'ورودی';
    return (
      <div
        dir="rtl"
        className={`w-64 rounded-xl border-2 border-sky-400 bg-sky-50 shadow-sm transition-shadow ${
          isRun ? STATUS_RING[status] ?? '' : selected ? 'shadow-lg ring-2 ring-sky-600' : ''
        }`}
      >
        <div className="flex items-start gap-2 px-3 py-2">
          <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-sky-500" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-sky-950">{title}</span>
              {isRun && (
                <span
                  className={`ms-auto shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    statusBadge(status) || 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {statusLabel(status)}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-sky-800">
              <bdi dir="ltr" className="max-w-full truncate font-mono">
                {id}
              </bdi>
              <span>· ورودی فلو</span>
            </div>
          </div>
          {!isRun && (
            <button
              type="button"
              title="حذف نود"
              aria-label="حذف نود"
              onClick={(e) => {
                e.stopPropagation();
                data.onDelete?.(id);
              }}
              className="nodrag nopan shrink-0 rounded px-1.5 text-xs text-sky-700 hover:bg-red-50 hover:text-red-700"
            >
              ×
            </button>
          )}
        </div>
        <div className="border-t border-sky-200">
          {ports.outputs.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-sky-700">بدون پورت</div>
          ) : (
            ports.outputs.map((port) => {
              const targets = data.outgoing.get(port.id) ?? [];
              return (
                <div
                  key={port.id}
                  className="relative border-b border-sky-100 px-3 py-1.5 text-right text-xs text-sky-950 last:border-b-0"
                >
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={port.id}
                    isConnectable={!isRun}
                    style={handleStyle(port.type, 'right')}
                  />
                  <div className="font-semibold">{port.label}</div>
                  <div className="text-[10px] text-sky-800">
                    {typeLabel(port.type)}
                    {ports.outputs.length > 1 && (
                      <bdi dir="ltr" className="ms-1 font-mono">
                        ({port.id})
                      </bdi>
                    )}
                  </div>
                  {targets.length > 0 && (
                    <div className="mt-0.5 break-all text-[10px] text-sky-800">
                      به نود <bdi dir="ltr">{targets.join('، ')}</bdi>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        {isRun && runStep && (
          <div className="space-y-1 border-t border-sky-200 px-3 py-2">
            <RunError runStep={runStep} />
          </div>
        )}
      </div>
    );
  }

  if (node.kind === 'output') {
    const title = node.label?.trim() || 'خروجی';
    return (
      <div
        dir="rtl"
        className={`w-64 rounded-xl border-2 border-emerald-500 bg-emerald-50 shadow-sm transition-shadow ${
          isRun ? STATUS_RING[status] ?? '' : selected ? 'shadow-lg ring-2 ring-emerald-700' : ''
        }`}
      >
        <div className="flex items-start gap-2 px-3 py-2">
          <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-emerald-950">{title}</span>
              {isRun && (
                <span
                  className={`ms-auto shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    statusBadge(status) || 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {statusLabel(status)}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-emerald-800">
              <bdi dir="ltr" className="max-w-full truncate font-mono">
                {id}
              </bdi>
              <span>· خروجی فلو</span>
            </div>
          </div>
          {!isRun && (
            <button
              type="button"
              title="حذف نود"
              aria-label="حذف نود"
              onClick={(e) => {
                e.stopPropagation();
                data.onDelete?.(id);
              }}
              className="nodrag nopan shrink-0 rounded px-1.5 text-xs text-emerald-700 hover:bg-red-50 hover:text-red-700"
            >
              ×
            </button>
          )}
        </div>
        {isRun && runStep && (
          <div className="border-t border-emerald-200 px-3 py-1.5">
            <RunError runStep={runStep} />
          </div>
        )}
        <div className="border-t border-emerald-200">
          {ports.inputs.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-emerald-700">بدون پورت</div>
          ) : (
            ports.inputs.map((port) => {
              const targets = data.outgoing.get(port.id) ?? [];
              const passThrough = targets.length > 0;
              const result = isRun
                ? data.outputs.find((o) => o.node_id === id && o.port === port.id)
                : undefined;
              return (
                <div
                  key={port.id}
                  className="relative border-b border-emerald-100 px-3 py-2 text-right text-xs text-emerald-950 last:border-b-0"
                >
                  <Handle
                    type="target"
                    position={Position.Left}
                    id={port.id}
                    isConnectable={!isRun}
                    style={handleStyle(port.type, 'left')}
                  />
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={port.id}
                    isConnectable={!isRun}
                    style={handleStyle(port.type, 'right')}
                  />
                  <div className="font-semibold">
                    {port.label}
                    <span className="ms-1 font-normal text-[10px] text-emerald-800">
                      ({typeLabel(port.type)})
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-emerald-800">
                    {passThrough ? (
                      <>
                        نمایش و عبور به <bdi dir="ltr">{targets.join('، ')}</bdi>
                      </>
                    ) : (
                      'خروجی نهایی (پایان مسیر)'
                    )}
                  </div>
                  {isRun && (
                    <div className="mt-1.5">
                      {result ? (
                        <OutputResultView result={result} portLabel={port.label} compact />
                      ) : (
                        <div className="text-[10px] text-emerald-700">
                          {status === 'error'
                            ? 'نتیجه‌ای ثبت نشد'
                            : status === 'done'
                              ? 'خروجی خالی'
                              : 'در انتظار نتیجه…'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  const external = !ports.inputs.some((p) => !p.optional && data.sources.has(p.id));
  const final = data.targets.length === 0;
  const outputPort = ports.outputs[0];
  const output = ports.missingEngine
    ? 'نامشخص'
    : typeLabel(
        outputPort?.type ??
          (node.kind === 'tts' || node.kind === 'denoise' ? 'audio' : 'text'),
      );
  const accent = KIND_ACCENT[node.kind] ?? 'border-l-4 border-l-slate-400';
  const dot = KIND_DOT[node.kind] ?? 'bg-slate-400';

  return (
    <div
      dir="rtl"
      className={`w-64 rounded-xl border-2 bg-white shadow-sm transition-shadow ${
        isRun ? (STATUS_CLASS[status] ?? STATUS_CLASS.pending) : 'border-slate-200'
      } ${!isRun && selected ? 'shadow-lg ring-2 ring-sky-500' : ''} ${
        node.engine_id ? accent : 'border-l-4 border-l-slate-400'
      }`}
    >
      <div className="flex items-start gap-2 px-3 py-2">
        <span className={`mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold">
              {node.engine_id ? node.engine_id : `خودکار (${node.kind})`}
            </span>
            {isRun && (
              <span
                className={`ms-auto shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  statusBadge(status) || 'bg-slate-100 text-slate-600'
                }`}
              >
                {statusLabel(status)}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
            <bdi dir="ltr" className="max-w-full truncate font-mono">
              {id}
            </bdi>
            <span>{kindLabel(node.kind)}</span>
            {node.model_id && (
              <span className="truncate font-mono" dir="ltr">
                · {node.model_id}
              </span>
            )}
          </div>
          {ports.missingEngine && (
            <div className="mt-1 text-[10px] text-amber-800">
              هسته «{node.engine_id}» نصب نیست
            </div>
          )}
        </div>
        {!isRun && (
          <button
            type="button"
            title="حذف نود"
            aria-label="حذف نود"
            onClick={(e) => {
              e.stopPropagation();
              data.onDelete?.(id);
            }}
            className="nodrag nopan shrink-0 rounded px-1.5 text-xs text-slate-400 hover:bg-red-50 hover:text-red-700"
          >
            ×
          </button>
        )}
      </div>

      <div className="border-t border-slate-200">
        {ports.inputs.length === 0 ? (
          <div className="px-3 py-1.5 text-[11px] text-slate-400">بدون ورودی</div>
        ) : (
          ports.inputs.map((port) => {
            const source = data.sources.get(port.id);
            const start = external && !port.optional;
            const input = portInputMode(node, port);
            const modeLabel =
              input === 'image_pdf'
                ? start
                  ? 'تصویر یا PDF'
                  : 'تصویر'
                : typeLabel(input);
            return (
              <div
                key={port.id}
                className={`relative px-3 py-1.5 text-left text-xs ${
                  start ? 'bg-sky-50 text-sky-900' : 'text-slate-600'
                }`}
              >
                <Handle
                  type="target"
                  position={Position.Left}
                  id={port.id}
                  isConnectable={!isRun}
                  style={handleStyle(port.type, 'left')}
                />
                <div className="break-words font-semibold">
                  {start ? 'ورودی فلو' : 'ورودی'}: {modeLabel}
                  {ports.inputs.length > 1 && (
                    <bdi dir="ltr"> ({port.id})</bdi>
                  )}
                </div>
                {source ? (
                  <div className="break-all">
                    از نود <bdi dir="ltr">{source}</bdi>
                  </div>
                ) : start ? (
                  <div className="text-[11px]">
                    هنگام اجرا:{' '}
                    {input === 'text' ? 'تایپ متن' : 'بارگذاری فایل'} یا انتخاب از کتابخانه
                  </div>
                ) : port.optional ? (
                  'اختیاری · وصل نیست'
                ) : (
                  'جایگزین · استفاده نمی‌شود'
                )}
              </div>
            );
          })
        )}
      </div>

      <div
        className={`relative rounded-b-lg border-t border-slate-200 px-3 py-2 text-right text-xs ${
          final ? 'bg-emerald-50 text-emerald-900' : 'text-slate-600'
        }`}
      >
        <div className="font-semibold">
          {final ? 'خروجی نهایی' : 'خروجی'}: {output}
        </div>
        {!final && (
          <div className="break-all">
            به نود <bdi dir="ltr">{data.targets.join('، ')}</bdi>
          </div>
        )}
        {outputPort && (
          <Handle
            type="source"
            position={Position.Right}
            id={outputPort.id}
            isConnectable={!isRun}
            style={handleStyle(outputPort.type, 'right')}
          />
        )}
      </div>

      {isRun && runStep && (
        <div className="space-y-1 border-t border-slate-200 px-3 py-2 text-[11px]">
          <RunError runStep={runStep} />
          {runStep.text && (
            <pre
              dir="auto"
              className="max-h-24 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-1.5 text-[11px] text-slate-700"
            >
              {runStep.text}
            </pre>
          )}
          {runStep.artifact_id && (
            <a
              href={`/library?artifact=${encodeURIComponent(runStep.artifact_id)}`}
              className="block text-sky-700 underline"
            >
              مشاهدهٔ خروجی در کتابخانه
            </a>
          )}
          {runStep.job_id && (
            <div className="font-mono text-[10px] text-slate-400" dir="ltr">
              job {runStep.job_id.slice(0, 8)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
