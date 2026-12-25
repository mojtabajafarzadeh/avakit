import { useCallback, useMemo, useState } from 'react';
import { defaultParams } from '../lib/params';
import type { EngineDescriptor } from '../types/api';

/**
 * Parameter form values for the selected engine. Derived defaults are returned until the
 * user edits a value, so switching engines never requires an effect or stale state.
 */
export function useEngineParams(
  engine: EngineDescriptor | null,
): [Record<string, unknown>, (values: Record<string, unknown>) => void, () => void] {
  const [state, setState] = useState<{ engineId: string; values: Record<string, unknown> } | null>(
    null,
  );
  const defaults = useMemo(() => defaultParams(engine), [engine]);
  const values =
    engine && state && state.engineId === engine.id ? state.values : defaults;
  const setValues = useCallback(
    (v: Record<string, unknown>) => {
      setState({ engineId: engine?.id ?? '', values: v });
    },
    [engine],
  );
  const resetValues = useCallback(() => {
    setState(null);
  }, []);
  return [values, setValues, resetValues];
}
