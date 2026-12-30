// Workflow graph helpers shared by the editor, canvas, inspector and run panel.
// Port ids and compatibility rules mirror the host pipeline runner.
import { kindLabel } from './format';
import { defaultParams } from './params';
import type {
  ArtifactKind,
  EngineDescriptor,
  Pipeline,
  PipelineEdge,
  PipelineNode,
} from '../types/api';

export type ArtifactType = 'audio' | 'text' | 'image' | 'pdf';
export type PortMode = 'text' | 'audio' | 'image_pdf' | 'pdf';

export interface WorkflowPort {
  id: string;
  /** null for the generic port of an automatic node */
  type: ArtifactType | null;
  label: string;
  optional: boolean;
  rate?: number;
  channels?: number;
}

export interface NodePorts {
  inputs: WorkflowPort[];
  output: WorkflowPort;
  missingEngine: boolean;
}

export const KINDS: EngineDescriptor['kind'][] = [
  'stt',
  'tts',
  'denoise',
  'ocr',
  'summarize',
  'translate',
];

const TYPE_LABELS: Record<string, string> = {
  audio: 'صدا',
  text: 'متن',
  image: 'تصویر',
  pdf: 'PDF',
};

export function typeLabel(type: string | null | undefined): string {
  if (!type) return 'عمومی';
  return TYPE_LABELS[type] ?? type;
}

export function engineOutputKind(engine: EngineDescriptor): ArtifactType {
  for (const entry of engine.produces) {
    const base = String(entry).split('+', 1)[0].trim().toLowerCase();
    if (base === 'audio' || base === 'text' || base === 'image' || base === 'pdf') {
      return base;
    }
  }
  return 'text';
}

export function portsForEngine(engine: EngineDescriptor): WorkflowPort[] {
  const accepts = engine.accepts.filter((a) => a && typeof a.type === 'string' && a.type);
  const counts = new Map<string, number>();
  for (const a of accepts) counts.set(a.type, (counts.get(a.type) ?? 0) + 1);
  const used = new Set<string>();
  return accepts.map((a, index) => {
    const type = a.type as ArtifactType;
    const withId = a as typeof a & { id?: unknown };
    let id =
      typeof withId.id === 'string' && withId.id
        ? withId.id
        : (counts.get(type) ?? 1) === 1
          ? type
          : `${type}:${index}`;
    if (used.has(id)) id = `${id}:${index}`;
    used.add(id);
    return {
      id,
      type,
      label: typeLabel(type),
      optional: Boolean(a.optional),
      rate: a.rate,
      channels: a.channels,
    };
  });
}

export function portsForNode(node: PipelineNode, engines: EngineDescriptor[]): NodePorts {
  if (node.engine_id) {
    const engine = engines.find((e) => e.id === node.engine_id);
    if (!engine) {
      return {
        inputs: [
          {
            id: 'in',
            type: null,
            label: `ورودی (${kindLabel(node.kind)})`,
            optional: false,
          },
        ],
        output: { id: 'out', type: null, label: 'خروجی', optional: false },
        missingEngine: true,
      };
    }
    const inputs = portsForEngine(engine);
    const outType = engineOutputKind(engine);
    return {
      inputs,
      output: {
        id: 'out',
        type: outType,
        label: `خروجی (${typeLabel(outType)})`,
        optional: false,
      },
      missingEngine: false,
    };
  }
  return {
    inputs: [
      {
        id: 'in',
        type: null,
        label: `ورودی (${kindLabel(node.kind)})`,
        optional: false,
      },
    ],
    output: { id: 'out', type: null, label: 'خروجی', optional: false },
    missingEngine: false,
  };
}

export function portCompatible(
  sourceType: ArtifactType | null,
  targetType: ArtifactType | null,
): boolean {
  if (!sourceType || !targetType) return true;
  if (sourceType === targetType) return true;
  return sourceType === 'pdf' && targetType === 'image';
}

export function portInputMode(node: PipelineNode, port: WorkflowPort): PortMode {
  if (port.type === 'text') return 'text';
  if (port.type === 'audio') return 'audio';
  if (port.type === 'image') return 'image_pdf';
  if (port.type === 'pdf') return 'pdf';
  if (node.kind === 'tts' || node.kind === 'summarize' || node.kind === 'translate') return 'text';
  if (node.kind === 'ocr') return 'image_pdf';
  return 'audio';
}

export function libraryKindsForPort(node: PipelineNode, port: WorkflowPort): ArtifactKind[] {
  const mode = portInputMode(node, port);
  if (mode === 'text') return ['text'];
  if (mode === 'audio') return ['audio'];
  if (mode === 'pdf') return ['pdf'];
  return ['image', 'pdf'];
}

export function nodeLabel(node: PipelineNode, engines: EngineDescriptor[]): string {
  if (node.engine_id) {
    return engines.find((e) => e.id === node.engine_id)?.id ?? node.engine_id;
  }
  return `خودکار · ${kindLabel(node.kind)}`;
}

function hasPath(edges: PipelineEdge[], from: string, to: string): boolean {
  if (from === to) return true;
  const outgoing = new Map<string, string[]>();
  for (const e of edges) {
    const list = outgoing.get(e.source) ?? [];
    list.push(e.target);
    outgoing.set(e.source, list);
  }
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const cur = stack.pop() as string;
    if (cur === to) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const next of outgoing.get(cur) ?? []) {
      if (!seen.has(next)) stack.push(next);
    }
  }
  return false;
}

export interface ConnectionCheck {
  ok: boolean;
  reason?: string;
}

export function checkConnection(params: {
  sourceId: string;
  targetId: string;
  sourcePort?: string | null;
  targetPort?: string | null;
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  engines: EngineDescriptor[];
  ignoreEdgeId?: string;
}): ConnectionCheck {
  const { sourceId, targetId, nodes, edges, engines } = params;
  const source = nodes.find((n) => n.id === sourceId);
  const target = nodes.find((n) => n.id === targetId);
  if (!source || !target) return { ok: false, reason: 'نود مبدأ یا مقصد پیدا نشد.' };
  if (sourceId === targetId) return { ok: false, reason: 'اتصال نود به خودش مجاز نیست.' };
  const srcPorts = portsForNode(source, engines);
  const tgtPorts = portsForNode(target, engines);
  const sourcePortId = params.sourcePort ?? srcPorts.output.id;
  if (sourcePortId !== srcPorts.output.id) {
    return { ok: false, reason: 'پورت خروجی نود مبدأ معتبر نیست.' };
  }
  const targetPortId = params.targetPort ?? tgtPorts.inputs[0]?.id ?? 'in';
  const targetPort = tgtPorts.inputs.find((p) => p.id === targetPortId);
  if (!targetPort) return { ok: false, reason: 'پورت ورودی نود مقصد معتبر نیست.' };
  const activeEdges = edges.filter((e) => e.id !== params.ignoreEdgeId);
  if (activeEdges.some((e) => e.target === targetId && e.target_port === targetPortId)) {
    return { ok: false, reason: 'این پورت ورودی از قبل به سیم دیگری وصل است.' };
  }
  if (!portCompatible(srcPorts.output.type, targetPort.type)) {
    return {
      ok: false,
      reason: `نوع خروجی (${typeLabel(srcPorts.output.type)}) با ورودی (${typeLabel(targetPort.type)}) سازگار نیست.`,
    };
  }
  if (hasPath(activeEdges, targetId, sourceId)) {
    return { ok: false, reason: 'این اتصال سبب ایجاد چرخه در گراف می‌شود.' };
  }
  return { ok: true };
}

function resolveTargetPortForUi(
  target: PipelineNode,
  targetPort: string,
  source: PipelineNode | undefined,
  engines: EngineDescriptor[],
  usedPorts: Set<string>,
): string {
  const ports = portsForNode(target, engines).inputs;
  if (ports.some((p) => p.id === targetPort)) return targetPort;
  if (ports.length === 1 && ports[0].id === 'in') return 'in';
  if (targetPort === 'in') {
    const sourceType = source ? portsForNode(source, engines).output.type : null;
    const free = ports.filter((p) => !usedPorts.has(p.id));
    const compatible = free.find((p) => portCompatible(sourceType, p.type));
    const chosen = compatible ?? free[0] ?? ports[0];
    return chosen ? chosen.id : targetPort;
  }
  if (targetPort.startsWith('in:')) {
    const idx = Number(targetPort.slice(3));
    if (Number.isInteger(idx) && idx >= 0 && idx < ports.length) return ports[idx].id;
  }
  return targetPort;
}

/** Normalize stored edges for the graph UI (maps legacy wildcard `in` handles to real ports). */
export function normalizeGraphForUi(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  engines: EngineDescriptor[],
): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  const clonedNodes = nodes.map((n) => ({
    ...n,
    params: { ...(n.params ?? {}) },
    position: { ...n.position },
  }));
  const byId = new Map(clonedNodes.map((n) => [n.id, n]));
  const usedByTarget = new Map<string, Set<string>>();
  const initialValid: PipelineEdge[] = [];
  const pending: PipelineEdge[] = [];
  for (const edge of edges) {
    const target = byId.get(edge.target);
    const ports = target ? portsForNode(target, engines).inputs : [];
    const exact = ports.some((p) => p.id === edge.target_port);
    if (exact) {
      const key = edge.target;
      const used = usedByTarget.get(key) ?? new Set<string>();
      if (!used.has(edge.target_port)) {
        used.add(edge.target_port);
        usedByTarget.set(key, used);
        initialValid.push({ ...edge });
      }
    } else {
      pending.push({ ...edge });
    }
  }
  const normalizedEdges: PipelineEdge[] = [...initialValid];
  for (const edge of pending) {
    const target = byId.get(edge.target);
    if (!target) continue;
    const used = usedByTarget.get(edge.target) ?? new Set<string>();
    const targetPort = resolveTargetPortForUi(
      target,
      edge.target_port,
      byId.get(edge.source),
      engines,
      used,
    );
    if (used.has(targetPort)) continue;
    used.add(targetPort);
    usedByTarget.set(edge.target, used);
    normalizedEdges.push({ ...edge, target_port: targetPort });
  }
  return { nodes: clonedNodes, edges: normalizedEdges };
}

export function graphFromPipeline(
  pipeline: Pipeline,
  engines: EngineDescriptor[],
): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  if (Array.isArray(pipeline.nodes) && Array.isArray(pipeline.edges)) {
    return normalizeGraphForUi(pipeline.nodes, pipeline.edges, engines);
  }
  const nodes: PipelineNode[] = pipeline.steps.map((st, i) => ({
    id: `n${i + 1}`,
    kind: st.kind,
    engine_id: st.engine_id,
    model_id: st.model_id,
    params: { ...(st.params ?? {}) },
    position: { x: 80 + i * 320, y: 140 },
  }));
  const edges: PipelineEdge[] = [];
  for (let i = 1; i < nodes.length; i += 1) {
    edges.push({
      id: `e${i}`,
      source: nodes[i - 1].id,
      target: nodes[i].id,
      source_port: 'out',
      target_port: 'in',
    });
  }
  return normalizeGraphForUi(nodes, edges, engines);
}

export function filterValidEdges(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  engines: EngineDescriptor[],
): PipelineEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const usedTargets = new Set<string>();
  const out: PipelineEdge[] = [];
  for (const edge of edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) continue;
    const srcPorts = portsForNode(source, engines);
    const tgtPorts = portsForNode(target, engines);
    if (edge.source_port !== srcPorts.output.id) continue;
    const input = tgtPorts.inputs.find((p) => p.id === edge.target_port);
    if (!input) continue;
    if (!portCompatible(srcPorts.output.type, input.type)) continue;
    const key = `${edge.target}:${edge.target_port}`;
    if (usedTargets.has(key)) continue;
    usedTargets.add(key);
    out.push(edge);
  }
  return out;
}

export function topologicalNodeIds(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
): string[] | null {
  const indegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const node of nodes) {
    indegree.set(node.id, 0);
    outgoing.set(node.id, []);
  }
  for (const edge of edges) {
    if (!indegree.has(edge.source) || !indegree.has(edge.target)) return null;
    outgoing.get(edge.source)?.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }
  const order: string[] = [];
  const used = new Set<string>();
  while (order.length < nodes.length) {
    const next = nodes.find(
      (n) => !used.has(n.id) && (indegree.get(n.id) ?? 0) === 0,
    );
    if (!next) return null;
    used.add(next.id);
    order.push(next.id);
    for (const target of outgoing.get(next.id) ?? []) {
      indegree.set(target, (indegree.get(target) ?? 0) - 1);
    }
  }
  return order;
}

export interface MissingInputPort {
  node: PipelineNode;
  port: WorkflowPort;
  key: string;
}

export function missingRequiredInputs(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  engines: EngineDescriptor[],
): MissingInputPort[] {
  const missing: MissingInputPort[] = [];
  const connected = new Map<string, Set<string>>();
  for (const edge of edges) {
    const set = connected.get(edge.target) ?? new Set<string>();
    set.add(edge.target_port);
    connected.set(edge.target, set);
  }
  for (const node of nodes) {
    const ports = portsForNode(node, engines);
    const wired = connected.get(node.id) ?? new Set<string>();
    const nonOptional = ports.inputs.filter((p) => !p.optional);
    // A node with several non-optional accepts entries treats them as alternatives (the host
    // requires at least one non-optional port). Once one is wired, the others are not required.
    const hasWiredNonOptional = nonOptional.some((p) => wired.has(p.id));
    for (const port of nonOptional) {
      if (wired.has(port.id)) continue;
      if (hasWiredNonOptional) continue;
      missing.push({ node, port, key: `${node.id}:${port.id}` });
    }
  }
  return missing;
}

export function nextNodeId(nodes: PipelineNode[]): string {
  const used = new Set(nodes.map((n) => n.id));
  let i = 1;
  while (used.has(`n${i}`)) i += 1;
  return `n${i}`;
}

export function nextEdgeId(edges: PipelineEdge[]): string {
  const used = new Set(edges.map((e) => e.id));
  let i = 1;
  while (used.has(`e${i}`)) i += 1;
  return `e${i}`;
}

export function engineBaseline(
  engine: EngineDescriptor,
  saved: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...defaultParams(engine) };
  if (saved) {
    for (const key of Object.keys(engine.params)) {
      if (key in saved) out[key] = saved[key];
    }
  }
  return out;
}

export function mergeNodeValues(
  baseline: Record<string, unknown>,
  params: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...baseline };
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) out[key] = value;
    }
  }
  return out;
}

export function diffFromBaseline(
  baseline: Record<string, unknown>,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(baseline), ...Object.keys(values)]);
  for (const key of keys) {
    const value = values[key];
    if (value === undefined) continue;
    if (Object.is(value, baseline[key])) continue;
    out[key] = value;
  }
  return out;
}
