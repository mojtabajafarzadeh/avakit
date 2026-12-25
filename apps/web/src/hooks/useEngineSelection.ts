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

function defaultModel(engine: EngineDescriptor | null): string {
  if (!engine) return '';
  return engine.default_model ?? engine.models[0]?.id ?? '';
}

/** Engines of one `kind`, with the selected engine/model derived from defaults until changed. */
export function useEngineSelection(
  allEngines: EngineDescriptor[],
  kind: EngineDescriptor['kind'],
): EngineSelection {
  const engines = useMemo(() => allEngines.filter((e) => e.kind === kind), [allEngines, kind]);
  const [sel, setSel] = useState<{ engineId: string; modelId: string } | null>(null);

  const engine = engines.find((e) => e.id === sel?.engineId) ?? engines[0] ?? null;
  const modelId =
    engine && sel && sel.engineId === engine.id && engine.models.length > 0
      ? sel.modelId
      : defaultModel(engine);
  const engineId = engine?.id ?? '';

  const setEngineId = useCallback(
    (id: string) => {
      const next = engines.find((e) => e.id === id) ?? null;
      setSel({ engineId: id, modelId: defaultModel(next) });
    },
    [engines],
  );
  const setModelId = useCallback(
    (id: string) => {
      setSel({ engineId: engineId, modelId: id });
    },
    [engineId],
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
