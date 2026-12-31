// Graph workflow editor: React Flow canvas + node palette + per-node inspector. Nodes are
// draggable engine, input and output nodes with typed ports; edges are validated for direction,
// type, target port uniqueness and acyclicity. Incompatible edges are removed only after
// confirmation. Positions and only param differences from defaults are saved.
import { useEffect, useMemo, useState } from 'react';
import { getEngineDefaults } from '../api/engines';
import { createPipeline, updatePipeline } from '../api/pipelines';
import { useModels } from '../hooks/useModels';
import {
  checkConnection,
  filterValidEdges,
  graphFromPipeline,
  isEndpointKind,
  nextEdgeId,
  nextNodeId,
  normalizeGraphForUi,
  portsForNode,
  topologicalNodeIds,
  validateGraphForSave,
  type GraphNodeKind,
} from '../lib/workflow';
import type {
  EngineDescriptor,
  Pipeline,
  PipelineEdge,
  PipelineNode,
  PipelinePosition,
} from '../types/api';
import NodeInspector, { cleanNodeParams } from './workflow/NodeInspector';
import WorkflowCanvas from './workflow/WorkflowCanvas';

const MAX_NODES = 10;

export interface PipelineEditorProps {
  /** Existing pipeline to edit, or null to create a new one. */
  pipeline: Pipeline | null;
  engines: EngineDescriptor[];
  onSaved: (pipeline: Pipeline) => void;
  onCancel: () => void;
}

export default function PipelineEditor({
  pipeline,
  engines,
  onSaved,
  onCancel,
}: PipelineEditorProps) {
  const [name, setName] = useState(pipeline?.name ?? '');
  const [graph, setGraph] = useState<{ nodes: PipelineNode[]; edges: PipelineEdge[] }>(() =>
    pipeline
      ? graphFromPipeline(pipeline, engines)
      : { nodes: [], edges: [] },
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeIdState, setSelectedEdgeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [savedDefaults, setSavedDefaults] = useState<Record<string, Record<string, unknown>>>({});
  const { models } = useModels();

  // Engines arrive asynchronously; remap legacy wildcard edges once manifests are available.
  const normalizedEdges = useMemo(
    () => normalizeGraphForUi(graph.nodes, graph.edges, engines).edges,
    [graph.nodes, graph.edges, engines],
  );

  const engineIdsKey = Array.from(
    new Set(
      graph.nodes
        .map((n) => n.engine_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  )
    .sort()
    .join(',');

  useEffect(() => {
    const ids = engineIdsKey ? engineIdsKey.split(',') : [];
    if (ids.length === 0) return;
    let cancelled = false;
    for (const id of ids) {
      getEngineDefaults(id)
        .then((res) => {
          if (cancelled) return;
          const values = res.values && typeof res.values === 'object' ? res.values : {};
          setSavedDefaults((prev) => ({ ...prev, [id]: values }));
        })
        .catch(() => {
          // Older host or a missing engine: manifest defaults still work.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [engineIdsKey]);

  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedEdgeId =
    selectedEdgeIdState && normalizedEdges.some((e) => e.id === selectedEdgeIdState)
      ? selectedEdgeIdState
      : null;

  function handleAddNode(
    kind: GraphNodeKind,
    engineId: string | null,
    position: PipelinePosition,
  ) {
    if (graph.nodes.length >= MAX_NODES) {
      setError('حداکثر ۱۰ نود در هر ورک‌فلو مجاز است.');
      return;
    }
    const id = nextNodeId(graph.nodes);
    let node: PipelineNode;
    if (isEndpointKind(kind)) {
      node = {
        id,
        kind,
        engine_id: null,
        model_id: null,
        params: {},
        label: kind === 'input' ? 'ورودی' : 'خروجی',
        ports: [{ id: 'p1', label: 'متن', type: 'text' }],
        position: { x: Math.round(position.x), y: Math.round(position.y) },
      };
    } else {
      node = {
        id,
        kind,
        engine_id: engineId,
        model_id: null,
        params: {},
        position: { x: Math.round(position.x), y: Math.round(position.y) },
      };
    }
    setGraph((g) => ({ ...g, nodes: [...g.nodes, node] }));
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    setConnectionError(null);
    setError(null);
  }

  function handleUpdateNode(next: PipelineNode) {
    const baseEdges = normalizeGraphForUi(graph.nodes, graph.edges, engines).edges;
    const nextNodes = graph.nodes.map((n) => (n.id === next.id ? next : n));
    const validEdges = filterValidEdges(nextNodes, baseEdges, engines);
    const removed = baseEdges.filter((e) => !validEdges.some((ne) => ne.id === e.id));
    if (removed.length > 0) {
      const ok = window.confirm(
        `با این تغییر ${removed.length} سیم ناسازگار حذف خواهد شد. ادامه می‌دهید؟`,
      );
      if (!ok) return;
    }
    setGraph((g) => {
      const currentNodes = g.nodes.map((n) => (n.id === next.id ? next : n));
      const currentBase = normalizeGraphForUi(g.nodes, g.edges, engines).edges;
      const edges = filterValidEdges(currentNodes, currentBase, engines);
      return { nodes: currentNodes, edges };
    });
    setConnectionError(null);
  }

  function handleDeleteNode(id: string) {
    setGraph((g) => ({
      nodes: g.nodes.filter((n) => n.id !== id),
      edges: g.edges.filter((e) => e.source !== id && e.target !== id),
    }));
    setSelectedNodeId((cur) => (cur === id ? null : cur));
    setSelectedEdgeId(null);
    setConnectionError(null);
    setError(null);
  }

  function handleDeleteEdge(id: string) {
    setGraph((g) => ({
      ...g,
      edges: normalizeGraphForUi(g.nodes, g.edges, engines).edges.filter((e) => e.id !== id),
    }));
    setSelectedEdgeId((cur) => (cur === id ? null : cur));
    setConnectionError(null);
  }

  function handleNodeMove(id: string, position: PipelinePosition) {
    setGraph((g) => ({
      ...g,
      nodes: g.nodes.map((n) =>
        n.id === id
          ? { ...n, position: { x: Math.round(position.x), y: Math.round(position.y) } }
          : n,
      ),
    }));
  }

  function handleConnect(connection: {
    source: string;
    target: string;
    sourcePort: string | null;
    targetPort: string | null;
  }) {
    const sourceNode = graph.nodes.find((n) => n.id === connection.source);
    const targetNode = graph.nodes.find((n) => n.id === connection.target);
    if (!sourceNode || !targetNode) return;
    const sourceOutputs = portsForNode(sourceNode, engines).outputs;
    const targetInputs = portsForNode(targetNode, engines).inputs;
    const sourcePort = connection.sourcePort ?? sourceOutputs[0]?.id ?? 'out';
    const targetPort = connection.targetPort ?? targetInputs[0]?.id ?? 'in';
    const check = checkConnection({
      sourceId: sourceNode.id,
      targetId: targetNode.id,
      sourcePort,
      targetPort,
      nodes: graph.nodes,
      edges: normalizedEdges,
      engines,
    });
    if (!check.ok) {
      setConnectionError(check.reason ?? 'اتصال نامعتبر است.');
      return;
    }
    const edge: PipelineEdge = {
      id: nextEdgeId(normalizedEdges),
      source: sourceNode.id,
      target: targetNode.id,
      source_port: sourcePort,
      target_port: targetPort,
    };
    setGraph((g) => {
      const edges = normalizeGraphForUi(g.nodes, g.edges, engines).edges;
      return { ...g, edges: [...edges, edge] };
    });
    setConnectionError(null);
    setError(null);
  }

  async function handleSave() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('نام ورک‌فلو را وارد کنید.');
      return;
    }
    if (trimmed.length > 120) {
      setError('نام ورک‌فلو حداکثر ۱۲۰ نویسه است.');
      return;
    }
    if (graph.nodes.length === 0) {
      setError('ورک‌فلو باید حداقل یک نود داشته باشد.');
      return;
    }
    if (graph.nodes.length > MAX_NODES) {
      setError('حداکثر ۱۰ نود در هر ورک‌فلو مجاز است.');
      return;
    }
    if (!topologicalNodeIds(graph.nodes, normalizedEdges)) {
      setError('گراف باید بی‌چرخه باشد و همهٔ سیم‌ها به نودهای موجود وصل باشند.');
      return;
    }
    const graphIssue = validateGraphForSave(graph.nodes, normalizedEdges, engines);
    if (graphIssue) {
      setError(graphIssue);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const nodesPayload: PipelineNode[] = graph.nodes.map((n) => {
        if (isEndpointKind(n.kind)) {
          const fallbackLabel = n.kind === 'input' ? 'ورودی' : 'خروجی';
          return {
            id: n.id,
            kind: n.kind,
            engine_id: null,
            model_id: null,
            params: {},
            label: (n.label ?? '').trim() || fallbackLabel,
            ports: (n.ports ?? []).map((p) => ({
              id: p.id,
              label: p.label.trim() || p.id,
              type: p.type,
            })),
            position: { x: n.position.x, y: n.position.y },
          };
        }
        return {
          id: n.id,
          kind: n.kind,
          engine_id: n.engine_id ?? null,
          model_id: n.model_id ?? null,
          params: cleanNodeParams(n, engines),
          position: { x: n.position.x, y: n.position.y },
        };
      });
      const edgesPayload: PipelineEdge[] = normalizedEdges.map((e) => ({ ...e }));
      const saved = pipeline
        ? await updatePipeline(pipeline.id, trimmed, nodesPayload, edgesPayload)
        : await createPipeline(trimmed, nodesPayload, edgesPayload);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-300 bg-slate-50 p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          {pipeline ? `ویرایش ورک‌فلوی «${pipeline.name}»` : 'ورک‌فلوی جدید'}
        </h2>
        <span className="text-xs text-slate-500">
          {graph.nodes.length} از {MAX_NODES} نود
        </span>
      </div>
      <label className="mb-4 block text-sm">
        <span className="text-slate-600">نام ورک‌فلو</span>
        <input
          type="text"
          value={name}
          maxLength={120}
          disabled={saving}
          onChange={(e) => setName(e.target.value)}
          placeholder="نام ورک‌فلو"
          className="mt-1 w-full max-w-xl rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-60"
        />
      </label>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <div className="overflow-hidden rounded-lg border border-slate-300 bg-white">
            <WorkflowCanvas
              nodes={graph.nodes}
              edges={normalizedEdges}
              engines={engines}
              mode="edit"
              selectedEdgeId={selectedEdgeId}
              disabled={saving}
              heightClass="h-[70vh] min-h-[440px]"
              onSelectNode={(id) => {
                setSelectedNodeId(id);
                if (id) setSelectedEdgeId(null);
              }}
              onSelectEdge={(id) => {
                setSelectedEdgeId(id);
                if (id) setSelectedNodeId(null);
              }}
              onNodeMove={handleNodeMove}
              onConnectEdge={handleConnect}
              onDeleteNode={handleDeleteNode}
              onDeleteEdge={handleDeleteEdge}
              onAddNode={handleAddNode}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            برای اتصال، سوکت خروجی نود را به سوکت ورودی نود دیگر بکشید. برای حذف سیم آن را روی بوم
            انتخاب کنید و «حذف سیم» را بزنید (یا کلید Delete را فشار دهید). نودهای ورودی/خروجی از
            پالت اضافه می‌شوند، نام و پورت‌هایشان در بازرس قابل ویرایش است و موقعیت همهٔ نودها
            همراه گراف ذخیره می‌شود.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded bg-slate-800 px-4 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {saving ? 'در حال ذخیره…' : 'ذخیرهٔ ورک‌فلو'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onCancel}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600 disabled:opacity-50"
            >
              لغو
            </button>
          </div>
          {connectionError && (
            <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
              {connectionError}
            </div>
          )}
          {error && (
            <div className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="min-w-0 lg:sticky lg:top-4">
          {selectedNode ? (
            <NodeInspector
              node={selectedNode}
              engines={engines}
              models={models}
              savedDefaults={
                selectedNode.engine_id ? savedDefaults[selectedNode.engine_id] : undefined
              }
              disabled={saving}
              onChange={handleUpdateNode}
              onDelete={() => handleDeleteNode(selectedNode.id)}
              onClose={() => setSelectedNodeId(null)}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-xs leading-6 text-slate-500">
              برای تنظیم هسته، مدل و پارامترهای هر نود، آن را روی بوم انتخاب کنید.
              <br />
              نودهای ورودی فقط سوکت ارسال دارند و نودهای خروجی هر ردیفشان یک سوکت دریافت و یک
              سوکت ارسال متناظر دارد؛ نود خروجی بدون سیم ادامه، پایان مسیر است.
              <br />
              اتصال‌ها فقط وقتی پذیرفته می‌شوند که جهت، نوع و سوکت‌ها سازگار باشند، سوکت ورودی
              خالی باشد و چرخه نسازند. تبدیل PDF به تصویر فقط برای هسته‌ها مجاز است.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
