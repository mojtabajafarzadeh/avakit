import { useCallback, useEffect, useState } from 'react';
import { listEngines, scanEngines } from '../api/engines';
import type { EngineDescriptor } from '../types/api';

export interface UseEnginesResult {
  engines: EngineDescriptor[];
  errors: Record<string, string>;
  loading: boolean;
  error: string | null;
  rescan: () => Promise<void>;
}

export function useEngines(): UseEnginesResult {
  const [engines, setEngines] = useState<EngineDescriptor[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listEngines()
      .then((r) => {
        if (cancelled) return;
        setEngines(r.engines);
        setErrors(r.errors);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rescan = useCallback(async () => {
    setLoading(true);
    try {
      const r = await scanEngines();
      setEngines(r.engines);
      setErrors(r.errors);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  return { engines, errors, loading, error, rescan };
}
