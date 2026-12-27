import { useCallback, useEffect, useMemo, useState } from 'react';
import { getEngineDefaults, saveEngineDefaults } from '../api/engines';
import { cleanDefaultsParams, defaultParams } from '../lib/params';
import type { EngineDescriptor } from '../types/api';

export interface EngineParamsController {
  values: Record<string, unknown>;
  setValues: (values: Record<string, unknown>) => void;
  resetValues: () => void;
  saveDefaults: () => Promise<void>;
  saving: boolean;
  savedMessage: { ok: boolean; text: string } | null;
}

/**
 * Parameter form values for the selected engine: manifest defaults overlaid by the engine's
 * saved defaults (GET /api/engines/{id}/defaults). Derived values are returned until the user
 * edits or saves, so switching engines never requires an effect or stale state.
 */
export function useEngineParams(engine: EngineDescriptor | null): EngineParamsController {
  const [edits, setEdits] = useState<{
    engineId: string;
    values: Record<string, unknown>;
  } | null>(null);
  const [savedByEngine, setSavedByEngine] = useState<Record<string, Record<string, unknown>>>({});
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<{
    engineId: string;
    ok: boolean;
    text: string;
  } | null>(null);

  const engineId = engine?.id ?? '';
  useEffect(() => {
    if (!engineId) return;
    let cancelled = false;
    getEngineDefaults(engineId)
      .then((res) => {
        if (cancelled) return;
        const values = res.values && typeof res.values === 'object' ? res.values : {};
        setSavedByEngine((prev) => ({ ...prev, [engineId]: values }));
      })
      .catch(() => {
        // An older host without the defaults endpoint must not block the parameter form.
      });
    return () => {
      cancelled = true;
    };
  }, [engineId]);

  const manifestDefaults = useMemo(() => defaultParams(engine), [engine]);
  const saved = engine ? savedByEngine[engine.id] : undefined;
  const baseline = useMemo(() => {
    const out: Record<string, unknown> = { ...manifestDefaults };
    if (engine && saved) {
      for (const key of Object.keys(engine.params)) {
        if (key in saved) out[key] = saved[key];
      }
    }
    return out;
  }, [engine, manifestDefaults, saved]);

  const values = engine && edits && edits.engineId === engine.id ? edits.values : baseline;

  const setValues = useCallback(
    (v: Record<string, unknown>) => {
      if (!engine) return;
      setEdits({ engineId: engine.id, values: v });
      setSavedMessage(null);
    },
    [engine],
  );

  const resetValues = useCallback(() => {
    setEdits(null);
    setSavedMessage(null);
  }, []);

  const saveDefaults = useCallback(async () => {
    if (!engine) return;
    const current = engine;
    const id = current.id;
    setSaving(true);
    try {
      const res = await saveEngineDefaults(id, cleanDefaultsParams(current, values));
      const savedValues = res.values && typeof res.values === 'object' ? res.values : {};
      setSavedByEngine((prev) => ({ ...prev, [id]: savedValues }));
      setEdits(null);
      setSavedMessage({ engineId: id, ok: true, text: 'به‌عنوان پیش‌فرض ذخیره شد.' });
    } catch (e) {
      setSavedMessage({
        engineId: id,
        ok: false,
        text: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setSaving(false);
    }
  }, [engine, values]);

  const message =
    savedMessage && engine && savedMessage.engineId === engine.id ? savedMessage : null;
  return { values, setValues, resetValues, saveDefaults, saving, savedMessage: message };
}
