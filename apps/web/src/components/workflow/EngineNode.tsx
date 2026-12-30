// Custom workflow node rendered on the @xyflow/react canvas: ports come from the engine
// manifest (or a generic in/out for automatic nodes), run status/output is shown read-only.
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { kindLabel } from '../../lib/format';
import type { EngineDescriptor, PipelineNode, PipelineRunStep } from '../../types/api';
import { portsForNode } from '../../lib/workflow';

export interface WorkflowNodeData extends Record<string, unknown> {
  node: PipelineNode;
  engines: EngineDescriptor[];
  mode: 'edit' | 'run';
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

const STATUS_LABEL: Record<string, string> = {
  pending: 'در انتظار',
  running: 'در حال اجرا',
  done: 'انجام شد',
  error: 'خطا',
  cancelled: 'لغو شد',
  skipped: 'رد شد',
};

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-600',
  running: 'bg-sky-100 text-sky-800',
  done: 'bg-emerald-100 text-emerald-800',
  error: 'bg-red-100 text-red-700',
  cancelled: 'bg-amber-100 text-amber-800',
  skipped: 'bg-slate-100 text-slate-500',
};

function portColor(type: string | null): string {
  if (type === 'audio') return '#0ea5e9';
  if (type === 'text') return '#10b981';
  if (type === 'image') return '#8b5cf6';
  if (type === 'pdf') return '#f43f5e';
  return '#64748b';
}

export default function EngineNode({ id, data, selected }: NodeProps<WorkflowFlowNode>) {
  const { node, engines, mode, runStep } = data;
  const ports = portsForNode(node, engines);
  const status = runStep?.status ?? 'pending';
  const isRun = mode === 'run';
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
                  STATUS_BADGE[status] ?? STATUS_BADGE.pending
                }`}
              >
                {STATUS_LABEL[status] ?? status}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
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
          ports.inputs.map((port) => (
            <div
              key={port.id}
              className="relative flex items-center justify-end gap-1.5 px-3 py-1 text-[11px]"
            >
              <Handle
                type="target"
                position={Position.Left}
                id={port.id}
                isConnectable={!isRun}
                style={{
                  left: -6,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 11,
                  height: 11,
                  minWidth: 0,
                  minHeight: 0,
                  backgroundColor: portColor(port.type),
                  borderColor: 'var(--app-bg)',
                  borderWidth: 2,
                }}
              />
              <span className="text-slate-700">{port.label}</span>
              <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-500" dir="ltr">
                {port.id}
              </span>
              {port.optional && (
                <span className="text-[10px] text-slate-400">(اختیاری)</span>
              )}
            </div>
          ))
        )}
      </div>

      <div className="relative flex items-center justify-start gap-1.5 border-t border-slate-200 px-3 py-1 text-[11px]">
        <span className="text-slate-600">{ports.output.label}</span>
        <Handle
          type="source"
          position={Position.Right}
          id={ports.output.id}
          isConnectable={!isRun}
          style={{
            right: -6,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 11,
            height: 11,
            minWidth: 0,
            minHeight: 0,
            backgroundColor: portColor(ports.output.type),
            borderColor: 'var(--app-bg)',
            borderWidth: 2,
          }}
        />
      </div>

      {isRun && runStep && (
        <div className="space-y-1 border-t border-slate-200 px-3 py-2 text-[11px]">
          {runStep.error_code && (
            <div className="rounded border border-red-200 bg-red-50 p-1.5 text-red-700">
              {runStep.error_code}: {runStep.error_message ?? ''}
            </div>
          )}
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
