// React Flow canvas shared by the workflow editor (edit mode) and the read-only run view.
// It owns the React Flow instance, translates pipeline graph nodes/edges to flow elements,
// keeps drag positions local until onNodeMove, and renders run status colors/animation.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from '@xyflow/react';
import type {
  EngineDescriptor,
  PipelineEdge,
  PipelineNode,
  PipelinePosition,
  PipelineRun,
} from '../../types/api';
import EngineNode, { type WorkflowFlowNode } from './EngineNode';
import EnginePalette from './EnginePalette';
import type { GraphNodeKind } from '../../lib/workflow';

const NODE_TYPES = { engine: EngineNode };
const PRO_OPTIONS = { hideAttribution: true };
const FIT_VIEW_OPTIONS = { padding: 0.2 };

export interface WorkflowCanvasProps {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  engines: EngineDescriptor[];
  mode: 'edit' | 'run';
  run?: PipelineRun | null;
  selectedEdgeId?: string | null;
  disabled?: boolean;
  heightClass?: string;
  onSelectNode?: (id: string | null) => void;
  onSelectEdge?: (id: string | null) => void;
  onNodeMove?: (id: string, position: PipelinePosition) => void;
  onConnectEdge?: (connection: {
    source: string;
    target: string;
    sourcePort: string | null;
    targetPort: string | null;
  }) => void;
  onDeleteNode?: (id: string) => void;
  onDeleteEdge?: (id: string) => void;
  onAddNode?: (
    kind: GraphNodeKind,
    engineId: string | null,
    position: PipelinePosition,
  ) => void;
}

function CanvasInner({
  nodes,
  edges,
  engines,
  mode,
  run,
  selectedEdgeId,
  disabled,
  heightClass = 'h-[70vh] min-h-[420px]',
  onSelectNode,
  onSelectEdge,
  onNodeMove,
  onConnectEdge,
  onDeleteNode,
  onDeleteEdge,
  onAddNode,
}: WorkflowCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();
  const editable = mode === 'edit' && !disabled;

  // Keep callback identity stable so adding/selecting nodes does not reset the flow state.
  const deleteNodeRef = useRef(onDeleteNode);
  const stableDelete = useCallback((id: string) => deleteNodeRef.current?.(id), []);
  useEffect(() => {
    deleteNodeRef.current = onDeleteNode;
  }, [onDeleteNode]);

  const runStepByNode = useMemo(() => {
    const map = new Map<string, PipelineRun['steps'][number]>();
    if (run) {
      for (const step of run.steps) map.set(step.node_id, step);
    }
    return map;
  }, [run]);

  const runOutputsByNode = useMemo(() => {
    const map = new Map<string, PipelineRun['outputs']>();
    if (run?.outputs) {
      for (const out of run.outputs) {
        const list = map.get(out.node_id) ?? [];
        list.push(out);
        map.set(out.node_id, list);
      }
    }
    return map;
  }, [run]);

  const desiredNodes = useMemo<WorkflowFlowNode[]>(
    () =>
      nodes.map((node) => {
        const incoming = edges.filter((e) => e.target === node.id);
        const outgoingEdges = edges.filter((e) => e.source === node.id);
        const sources = new Map<string, string>();
        for (const e of incoming) {
          sources.set(
            e.target_port,
            e.source_port && e.source_port !== 'out'
              ? `${e.source}:${e.source_port}`
              : e.source,
          );
        }
        const outgoing = new Map<string, string[]>();
        for (const e of outgoingEdges) {
          const list = outgoing.get(e.source_port) ?? [];
          list.push(e.target);
          outgoing.set(e.source_port, list);
        }
        return {
          id: node.id,
          type: 'engine' as const,
          position: node.position,
          data: {
            node,
            engines,
            mode,
            sources,
            targets: [...new Set(outgoingEdges.map((e) => e.target))],
            outgoing,
            outputs: runOutputsByNode.get(node.id) ?? [],
            runStep: runStepByNode.get(node.id),
            onDelete: mode === 'edit' ? stableDelete : undefined,
          },
        };
      }),
    [nodes, edges, engines, mode, runStepByNode, runOutputsByNode, stableDelete],
  );

  const hasRun = mode === 'run' && !!run;
  const desiredEdges = useMemo<Edge[]>(() => {
    const statusByNode = new Map<string, string>();
    if (run) {
      for (const step of run.steps) statusByNode.set(step.node_id, step.status);
    }
    return edges.map((edge) => {
      let stroke = '#94a3b8';
      let animated = false;
      let dash: string | undefined;
      if (hasRun && run) {
        const sourceStatus = statusByNode.get(edge.source) ?? 'pending';
        const targetStatus = statusByNode.get(edge.target) ?? 'pending';
        if (sourceStatus === 'error' || targetStatus === 'error') {
          stroke = '#ef4444';
        } else if (sourceStatus === 'cancelled' || targetStatus === 'cancelled') {
          stroke = '#f59e0b';
          dash = '6 4';
        } else if (sourceStatus === 'skipped' || targetStatus === 'skipped') {
          stroke = '#cbd5e1';
          dash = '6 4';
        } else if (sourceStatus === 'done' && targetStatus === 'done') {
          stroke = '#10b981';
        } else if (
          targetStatus === 'running' ||
          sourceStatus === 'running' ||
          (run.status === 'running' && sourceStatus === 'done')
        ) {
          stroke = '#0ea5e9';
          animated = run.status === 'running';
        }
      }
      const selected = mode === 'edit' && edge.id === selectedEdgeId;
      const edgeStroke = selected ? '#0284c7' : stroke;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.source_port,
        targetHandle: edge.target_port,
        animated,
        style: {
          stroke: edgeStroke,
          strokeWidth: selected ? 3.5 : 2,
          strokeDasharray: dash,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: edgeStroke,
          width: 18,
          height: 18,
        },
      };
    });
  }, [edges, hasRun, run, mode, selectedEdgeId]);

  const [flowNodes, setFlowNodes, onFlowNodesChange] = useNodesState<WorkflowFlowNode>([]);
  const [flowEdges, setFlowEdges, onFlowEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    setFlowNodes(desiredNodes);
  }, [desiredNodes, setFlowNodes]);

  useEffect(() => {
    setFlowEdges(desiredEdges);
  }, [desiredEdges, setFlowEdges]);

  function handleConnect(connection: Connection) {
    if (!editable) return;
    onConnectEdge?.({
      source: connection.source,
      target: connection.target,
      sourcePort: connection.sourceHandle ?? null,
      targetPort: connection.targetHandle ?? null,
    });
  }

  function handleAdd(kind: GraphNodeKind, engineId: string | null) {
    if (!editable || !onAddNode) return;
    const rect = wrapperRef.current?.getBoundingClientRect();
    const center = rect
      ? screenToFlowPosition({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        })
      : { x: 240, y: 180 };
    const offset = (nodes.length % 5) * 26;
    onAddNode(kind, engineId, {
      x: Math.round(center.x - 128 + offset),
      y: Math.round(center.y - 70 + offset),
    });
  }

  return (
    <div ref={wrapperRef} className={`relative w-full overflow-hidden rounded-lg ${heightClass}`}>
      <div dir="ltr" className="h-full w-full">
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onFlowNodesChange}
          onEdgesChange={onFlowEdgesChange}
          onConnect={handleConnect}
          onNodeClick={(_event, node) => {
            if (mode === 'edit') {
              onSelectEdge?.(null);
              onSelectNode?.(node.id);
            }
          }}
          onEdgeClick={(_event, edge) => {
            if (mode === 'edit') {
              onSelectNode?.(null);
              onSelectEdge?.(edge.id);
            }
          }}
          onPaneClick={() => {
            if (mode === 'edit') {
              onSelectNode?.(null);
              onSelectEdge?.(null);
            }
          }}
          onNodeDragStop={(_event, node) => {
            if (mode === 'edit') {
              const position = { x: node.position.x, y: node.position.y };
              onNodeMove?.(node.id, position);
            }
          }}
          onNodesDelete={(deleted) => {
            if (mode !== 'edit') return;
            for (const node of deleted) onDeleteNode?.(node.id);
          }}
          onEdgesDelete={(deleted) => {
            if (mode !== 'edit') return;
            for (const edge of deleted) onDeleteEdge?.(edge.id);
          }}
          nodesDraggable={editable}
          nodesConnectable={editable}
          elementsSelectable={mode === 'edit'}
          nodesFocusable={mode === 'edit'}
          edgesFocusable={mode === 'edit'}
          deleteKeyCode={editable ? ['Backspace', 'Delete'] : null}
          connectionRadius={26}
          connectionLineStyle={{ stroke: '#0ea5e9', strokeWidth: 2 }}
          fitView
          fitViewOptions={FIT_VIEW_OPTIONS}
          minZoom={0.25}
          maxZoom={2}
          proOptions={PRO_OPTIONS}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="var(--flow-dot, #cbd5e1)"
          />
          <Controls showInteractive={false} />
          <MiniMap
            className="hidden sm:block"
            pannable
            zoomable
            bgColor="var(--app-bg)"
            maskColor="rgba(100, 116, 139, 0.18)"
            nodeColor="#94a3b8"
            nodeStrokeWidth={0}
          />
        </ReactFlow>
      </div>

      {mode === 'edit' && onAddNode && (
        <EnginePalette
          engines={engines}
          onAdd={handleAdd}
          disabled={disabled}
          limitReached={nodes.length >= 10}
        />
      )}

      {mode === 'edit' && selectedEdgeId && onDeleteEdge && (
        <div
          dir="rtl"
          className="absolute top-3 z-20 flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs shadow"
          style={{ insetInlineEnd: 12 }}
        >
          <span className="text-slate-600">سیم انتخاب‌شده</span>
          <button
            type="button"
            onClick={() => onDeleteEdge(selectedEdgeId)}
            className="rounded border border-red-300 px-2 py-0.5 text-red-700 hover:border-red-600"
          >
            حذف سیم
          </button>
        </div>
      )}

      {mode === 'edit' && nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
          <div
            dir="rtl"
            className="max-w-sm rounded-xl border border-dashed border-slate-300 bg-white/80 p-4 text-center text-sm text-slate-500"
          >
            برای ساخت ورک‌فلو، از پالت «+ افزودن نود» یک هسته، نود خودکار، نود ورودی یا نود خروجی
            اضافه کنید؛ سپس سوکت‌های خروجی را به سوکت‌های ورودی وصل کنید.
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorkflowCanvas(props: WorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
