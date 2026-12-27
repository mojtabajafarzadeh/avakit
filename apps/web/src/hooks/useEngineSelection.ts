import { useCallback, useMemo, useState } from 'react';
import type { EngineDescriptor } from '../types/api';

export interface EngineSelection {
  engines: EngineDescriptor[];
  engine: EngineDescriptor | null;
  engineId: string;
  modelId: string;
  setEngineId: (id: string) => void;
  setModelId: (id: string) => void;
}

interface StoredSelection {
  engineId: string;
  modelId: string;
}

const STORAGE_KEY_PREFIX = 'avakit-engine-selection:';

function storageKey(kind: EngineDescriptor['kind']): string {
  return `${STORAGE_KEY_PREFIX}${kind}`;
}

function readStoredSelection(kind: EngineDescriptor['kind']): StoredSelection | null {
  try {
    const raw = localStorage.getItem(storageKey(kind));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.engineId !== 'string') return null;
    return {
      engineId: obj.engineId,
      modelId: typeof obj.modelId === 'string' ? obj.modelId : '',
    };
  } catch {
    return null;
  }
}

function writeStoredSelection(kind: EngineDescriptor['kind'], selection: StoredSelection): void {
  try {
    localStorage.setItem(storageKey(kind), JSON.stringify(selection));
  } catch {
    // Storage can be unavailable (private mode); the selection still holds for the current page.
  }
}

function defaultModel(engine: EngineDescriptor | null): string {
  if (!engine) return '';
  return engine.default_model ?? engine.models[0]?.id ?? '';
}

/**
 * Engines of one `kind`, with the selected engine/model derived from the stored browser choice
 * (falling back to defaults when it is not installed) so navigating between pages keeps it.
 */
export function useEngineSelection(
  allEngines: EngineDescriptor[],
  kind: EngineDescriptor['kind'],
): EngineSelection {
  const engines = useMemo(() => allEngines.filter((e) => e.kind === kind), [allEngines, kind]);
  const [sel, setSel] = useState<StoredSelection | null>(() => readStoredSelection(kind));

  const engine = engines.find((e) => e.id === sel?.engineId) ?? engines[0] ?? null;
  const requestedModel = engine && sel && sel.engineId === engine.id ? sel.modelId : null;
  const modelId =
    engine && requestedModel !== null && engine.models.some((m) => m.id === requestedModel)
      ? requestedModel
      : defaultModel(engine);
  const engineId = engine?.id ?? '';

  const setEngineId = useCallback(
    (id: string) => {
      const next = engines.find((e) => e.id === id) ?? null;
      const nextSel = { engineId: id, modelId: defaultModel(next) };
      setSel(nextSel);
      writeStoredSelection(kind, nextSel);
    },
    [engines, kind],
  );
  const setModelId = useCallback(
    (id: string) => {
      const nextSel = { engineId, modelId: id };
      setSel(nextSel);
      writeStoredSelection(kind, nextSel);
    },
    [engineId, kind],
  );

  return { engines, engine, engineId, modelId, setEngineId, setModelId };
}

export function modelInstalledChecker(
  models: { engine_id: string; model_id: string; complete: boolean }[],
): (engineId: string, modelId: string) => boolean | null {
  return (engineId: string, modelId: string) => {
    const m = models.find((x) => x.engine_id === engineId && x.model_id === modelId);
    if (!m) return null;
    return m.complete;
  };
}
