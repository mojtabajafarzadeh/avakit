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
  PipelinePort,
} from '../types/api';

export type ArtifactType = ArtifactKind;
export type PortMode = 'text' | 'audio' | 'image' | 'image_pdf' | 'pdf';
export type GraphNodeKind = EngineDescriptor['kind'] | 'input' | 'output';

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
  kind: 'engine' | 'input' | 'output';
  inputs: WorkflowPort[];
  outputs: WorkflowPort[];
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

export const PORT_TYPES: ArtifactType[] = ['text', 'audio', 'image', 'pdf'];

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

export function isEndpointKind(kind: string): kind is 'input' | 'output' {
  return kind === 'input' || kind === 'output';
}

export function isEndpointNode(node: PipelineNode): boolean {
  return isEndpointKind(node.kind);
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

function endpointPorts(node: PipelineNode): WorkflowPort[] {
  return (node.ports ?? []).map((p) => ({
    id: p.id,
    type: p.type,
    label: p.label?.trim() || p.id,
    optional: false,
  }));
}

function engineOutputPort(engine: EngineDescriptor): WorkflowPort {
  const outType = engineOutputKind(engine);
  return {
    id: 'out',
    type: outType,
    label: `خروجی (${typeLabel(outType)})`,
    optional: false,
  };
}

export function portsForNode(node: PipelineNode, engines: EngineDescriptor[]): NodePorts {
  if (node.kind === 'input') {
    return {
      kind: 'input',
      inputs: [],
      outputs: endpointPorts(node),
      missingEngine: false,
    };
  }
  if (node.kind === 'output') {
    const ports = endpointPorts(node);
    return {
      kind: 'output',
      inputs: ports.map((p) => ({ ...p })),
      outputs: ports.map((p) => ({ ...p })),
      missingEngine: false,
    };
  }
  if (node.engine_id) {
    const engine = engines.find((e) => e.id === node.engine_id);
    if (!engine) {
      return {
        kind: 'engine',
        inputs: [
          {
            id: 'in',
            type: null,
            label: `ورودی (${kindLabel(node.kind)})`,
            optional: false,
          },
        ],
        outputs: [{ id: 'out', type: null, label: 'خروجی', optional: false }],
        missingEngine: true,
      };
    }
    return {
      kind: 'engine',
      inputs: portsForEngine(engine),
      outputs: [engineOutputPort(engine)],
      missingEngine: false,
    };
  }
  return {
    kind: 'engine',
    inputs: [
      {
        id: 'in',
        type: null,
        label: `ورودی (${kindLabel(node.kind)})`,
        optional: false,
      },
    ],
    outputs: [{ id: 'out', type: null, label: 'خروجی', optional: false }],
    missingEngine: false,
  };
}

export function portCompatible(
  sourceType: ArtifactType | null,
  targetType: ArtifactType | null,
  options?: { targetIsEngine?: boolean },
): boolean {
  if (!sourceType || !targetType) return true;
  if (sourceType === targetType) return true;
  const targetIsEngine = options?.targetIsEngine ?? true;
  return targetIsEngine && sourceType === 'pdf' && targetType === 'image';
}

export function portInputMode(node: PipelineNode, port: WorkflowPort): PortMode {
  if (port.type === 'text') return 'text';
  if (port.type === 'audio') return 'audio';
  if (port.type === 'image') return node.kind === 'input' ? 'image' : 'image_pdf';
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
  if (mode === 'image') return ['image'];
  return ['image', 'pdf'];
}

export function nodeLabel(node: PipelineNode, engines: EngineDescriptor[]): string {
  if (node.kind === 'input') return node.label?.trim() || 'ورودی';
  if (node.kind === 'output') return node.label?.trim() || 'خروجی';
  if (node.engine_id) {
    return engines.find((e) => e.id === node.engine_id)?.id ?? node.engine_id;
  }
  return `خودکار · ${kindLabel(node.kind)}`;
}

export function nextPortId(ports: PipelinePort[]): string {
  const used = new Set(ports.map((p) => p.id));
  let i = 1;
  while (used.has(`p${i}`)) i += 1;
  return `p${i}`;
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
  if (srcPorts.outputs.length === 0) {
    return { ok: false, reason: 'نود مبدأ پورت خروجی ندارد.' };
  }
  const sourcePortId = params.sourcePort ?? srcPorts.outputs[0].id;
  const sourcePort = srcPorts.outputs.find((p) => p.id === sourcePortId);
  if (!sourcePort) {
    return { ok: false, reason: 'پورت خروجی نود مبدأ معتبر نیست.' };
  }
  if (tgtPorts.inputs.length === 0) {
    return {
      ok: false,
      reason:
        target.kind === 'input'
          ? 'نود ورودی فقط سوکت ارسال دارد و سوکت دریافت نمی‌پذیرد.'
          : 'پورت ورودی نود مقصد معتبر نیست.',
    };
  }
  const targetPortId = params.targetPort ?? tgtPorts.inputs[0].id;
  const targetPort = tgtPorts.inputs.find((p) => p.id === targetPortId);
  if (!targetPort) return { ok: false, reason: 'پورت ورودی نود مقصد معتبر نیست.' };
  const activeEdges = edges.filter((e) => e.id !== params.ignoreEdgeId);
  if (activeEdges.some((e) => e.target === targetId && e.target_port === targetPortId)) {
    return { ok: false, reason: 'این پورت ورودی از قبل به سیم دیگری وصل است.' };
  }
  const targetIsEngine = !isEndpointKind(target.kind);
  if (!portCompatible(sourcePort.type, targetPort.type, { targetIsEngine })) {
    return {
      ok: false,
      reason: `نوع خروجی (${typeLabel(sourcePort.type)}) با ورودی (${typeLabel(targetPort.type)}) سازگار نیست.`,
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
  sourcePort: string,
  engines: EngineDescriptor[],
  usedPorts: Set<string>,
): string {
  const ports = portsForNode(target, engines).inputs;
  if (ports.some((p) => p.id === targetPort)) return targetPort;
  if (ports.length === 1 && ports[0].id === 'in') return 'in';
  if (targetPort === 'in') {
    const sourcePorts = source ? portsForNode(source, engines) : null;
    const src =
      sourcePorts?.outputs.find((p) => p.id === sourcePort) ?? sourcePorts?.outputs[0];
    const sourceType = src?.type ?? null;
    const free = ports.filter((p) => !usedPorts.has(p.id));
    const targetIsEngine = !isEndpointKind(target.kind);
    const compatible = free.find((p) =>
      portCompatible(sourceType, p.type, { targetIsEngine }),
    );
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
    ports: n.ports ? n.ports.map((p) => ({ ...p })) : n.ports,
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
      edge.source_port,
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
    const srcPort = srcPorts.outputs.find((p) => p.id === edge.source_port);
    if (!srcPort) continue;
    const input = tgtPorts.inputs.find((p) => p.id === edge.target_port);
    if (!input) continue;
    const targetIsEngine = !isEndpointKind(target.kind);
    if (!portCompatible(srcPort.type, input.type, { targetIsEngine })) continue;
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

/** Save-time check mirroring the host's `validate_graph_for_run` endpoint rules.
 *
 * Returns the first user-facing problem (Persian, naming the node/port) or null when the graph
 * can be saved and run. Engine wiring is still validated by the host at run time.
 */
export function validateGraphForSave(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  engines: EngineDescriptor[],
): string | null {
  const incomingKeys = new Set(edges.map((e) => `${e.target}:${e.target_port}`));
  for (const node of nodes) {
    if (!isEndpointKind(node.kind)) continue;
    const name = nodeLabel(node, engines);
    const ports = node.ports ?? [];
    if (ports.length === 0) {
      const kindText = node.kind === 'input' ? 'ورودی' : 'خروجی';
      return `نود ${kindText} «${name}» (${node.id}) هیچ پورتی ندارد؛ حداقل یک پورت تعریف کنید.`;
    }
    if (node.kind === 'input') {
      if (!edges.some((e) => e.source === node.id)) {
        return `نود ورودی «${name}» (${node.id}) به جایی وصل نیست؛ حداقل یک پورت آن باید به نود دیگری سیم شود.`;
      }
      continue;
    }
    if (!edges.some((e) => e.target === node.id)) {
      return `نود خروجی «${name}» (${node.id}) ورودی ندارد؛ حداقل یک پورت آن باید از نود دیگری سیم بگیرد.`;
    }
    for (const port of ports) {
      const hasOut = edges.some((e) => e.source === node.id && e.source_port === port.id);
      if (hasOut && !incomingKeys.has(`${node.id}:${port.id}`)) {
        const portName = port.label?.trim() || port.id;
        return `پورت «${portName}» (${port.id}) نود خروجی «${name}» (${node.id}) سیم خروجی دارد ولی ورودی ندارد.`;
      }
    }
  }
  return null;
}

export interface MissingInputPort {
  node: PipelineNode;
  port: WorkflowPort;
  key: string;
}

/** Required input-node ports that are connected by wires (each needs a run input field). */
export function connectedInputNodePorts(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  engines: EngineDescriptor[],
): MissingInputPort[] {
  const connected = new Set(edges.map((e) => `${e.source}:${e.source_port}`));
  const out: MissingInputPort[] = [];
  for (const node of nodes) {
    if (node.kind !== 'input') continue;
    for (const port of portsForNode(node, engines).outputs) {
      const key = `${node.id}:${port.id}`;
      if (connected.has(key)) out.push({ node, port, key });
    }
  }
  return out;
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
    if (isEndpointKind(node.kind)) continue;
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
