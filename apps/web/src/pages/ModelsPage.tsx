import { useCallback, useEffect, useRef, useState } from 'react';
import { scanEngines } from '../api/engines';
import {
  deleteInstalledModel,
  deleteModelAddon,
  downloadModel,
  downloadModelAddon,
  importModel,
  importModelUpload,
  importModelZip,
  importModelZipUpload,
  installApiModel,
  installHfModel,
  installModelFilePath,
  installModelFileUpload,
  installModelZipPath,
  installModelZipUpload,
  listModels,
  previewHfModel,
} from '../api/models';
import Layout from '../components/Layout';
import ParamForm from '../components/ParamForm';
import { KIND_LABELS } from '../lib/format';
import { cleanDefaultsParams, defaultsForSchema, paramLabel } from '../lib/params';
import type {
  EngineDescriptor,
  HfPreview,
  ModelAddonStatus,
  ModelFileStatus,
  ModelStatus,
  ModelsResponse,
  ParamSchema,
} from '../types/api';

const SECTION_ORDER: EngineDescriptor['kind'][] = [
  'stt',
  'tts',
  'denoise',
  'ocr',
  'summarize',
  'translate',
];

function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function modelSection(model: ModelStatus, engines: ModelsResponse['engines']): string {
  if (model.kind) return model.kind;
  return engines.find((e) => e.id === model.engine_id)?.kind ?? 'other';
}

function sectionLabel(kind: string): string {
  return KIND_LABELS[kind] ?? (kind === 'other' ? 'سایر' : kind);
}

function statusBadge(m: ModelStatus): { label: string; cls: string } {
  if (m.source === 'api') return { label: 'آماده استفاده', cls: 'bg-emerald-100 text-emerald-800' };
  if (m.complete) return { label: 'نصب و تأییدشده', cls: 'bg-emerald-100 text-emerald-800' };
  if (m.active || m.state.state === 'downloading')
    return { label: 'در حال دانلود', cls: 'bg-sky-100 text-sky-800' };
  if (m.state.state === 'error')
    return { label: 'خطا', cls: 'bg-red-100 text-red-700' };
  if (m.state.state === 'partial')
    return { label: 'ناقص (همه فایل‌ها نصب نشده)', cls: 'bg-amber-100 text-amber-800' };
  if (m.installed) return { label: 'فایل‌ها هست ولی تأیید نشد', cls: 'bg-amber-100 text-amber-800' };
  const partial = m.files.reduce((s, f) => s + f.partial_bytes, 0);
  if (partial > 0) return { label: 'ناقص (قابل ادامه)', cls: 'bg-amber-100 text-amber-800' };
  return { label: 'نصب نشده', cls: 'bg-slate-100 text-slate-700' };
}

function sourceBadge(m: ModelStatus): { label: string; cls: string } {
  if (m.source === 'hf') return { label: 'از هاگینگ‌فیس', cls: 'bg-violet-100 text-violet-800' };
  if (m.source === 'zip') return { label: 'از ZIP', cls: 'bg-amber-100 text-amber-800' };
  if (m.source === 'local') return { label: 'از فایل محلی', cls: 'bg-sky-100 text-sky-800' };
  if (m.source === 'api') return { label: 'تعریف‌شده با API', cls: 'bg-teal-100 text-teal-800' };
  return { label: 'رسمی (manifest)', cls: 'bg-slate-100 text-slate-600' };
}

function fileBadge(f: ModelFileStatus): { label: string; cls: string } {
  if (f.verified) return { label: 'تأییدشده', cls: 'text-emerald-700' };
  if (f.present) return { label: 'نامعتبر', cls: 'text-red-700' };
  if (f.partial_bytes > 0)
    return { label: `ناقص (${formatBytes(f.partial_bytes)})`, cls: 'text-amber-700' };
  return { label: 'موجود نیست', cls: 'text-slate-500' };
}

function addonBadge(a: ModelAddonStatus): { label: string; cls: string } {
  if (a.complete) return { label: 'نصب‌شده', cls: 'bg-emerald-100 text-emerald-800' };
  if (a.active || a.state.state === 'downloading' || a.state.state === 'queued')
    return { label: 'در حال دانلود', cls: 'bg-sky-100 text-sky-800' };
  if (a.state.state === 'error') return { label: 'خطا', cls: 'bg-red-100 text-red-700' };
  if (a.installed || a.state.state === 'partial')
    return { label: 'ناقص', cls: 'bg-amber-100 text-amber-800' };
  return { label: 'نصب نشده', cls: 'bg-slate-100 text-slate-600' };
}

export default function ModelsPage() {
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [engines, setEngines] = useState<ModelsResponse['engines']>([]);
  const [fullEngines, setFullEngines] = useState<EngineDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [engineErrors, setEngineErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [messages, setMessages] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [pathInputs, setPathInputs] = useState<Record<string, string>>({});
  const [zipPathInputs, setZipPathInputs] = useState<Record<string, string>>({});
  const [addonSearch, setAddonSearch] = useState<Record<string, string>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const zipInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const zipFileRef = useRef<HTMLInputElement | null>(null);

  // "add model" card
  const [addTab, setAddTab] = useState<'hf' | 'zip' | 'file' | 'api'>('hf');
  const [hfUrl, setHfUrl] = useState('');
  const [hfPreview, setHfPreview] = useState<HfPreview | null>(null);
  const [hfEngine, setHfEngine] = useState('');
  const [hfModelId, setHfModelId] = useState('');
  const [zipEngine, setZipEngine] = useState('');
  const [zipModelId, setZipModelId] = useState('');
  const [zipSourcePath, setZipSourcePath] = useState('');
  const [fileEngine, setFileEngine] = useState('');
  const [fileModelId, setFileModelId] = useState('');
  const [fileSourcePath, setFileSourcePath] = useState('');
  const fileModelRef = useRef<HTMLInputElement | null>(null);
  const [apiEngine, setApiEngine] = useState('');
  const [apiModelId, setApiModelId] = useState('');
  const [apiConfig, setApiConfig] = useState<{
    engineId: string;
    values: Record<string, unknown>;
  } | null>(null);
  const [addMessage, setAddMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const defaultEngine = engines[0]?.id ?? '';
  const selectedHfEngine = hfEngine || defaultEngine;
  const selectedZipEngine = zipEngine || defaultEngine;
  const selectedFileEngine = fileEngine || defaultEngine;
  const selectedZipKind = engines.find((e) => e.id === selectedZipEngine)?.kind ?? null;
  // A manifest model with the same id already owns `<models>/<engine>/<id>/`; installing a
  // custom model under that id is rejected by the host, so warn before the user tries.
  const hfManifestCollision =
    hfPreview !== null &&
    models.some(
      (m) =>
        m.engine_id === selectedHfEngine && m.model_id === hfModelId.trim() && !m.custom,
    );
  const zipManifestCollision = models.some(
    (m) => m.engine_id === selectedZipEngine && m.model_id === zipModelId.trim() && !m.custom,
  );
  const fileManifestCollision = models.some(
    (m) => m.engine_id === selectedFileEngine && m.model_id === fileModelId.trim() && !m.custom,
  );
  const hasSummarizeEngine = engines.some((e) => e.kind === 'summarize');
  const apiEngines = fullEngines.filter((e) => e.api_model && e.api_model.params.length > 0);
  const selectedApiEngine =
    apiEngines.find((e) => e.id === apiEngine) ?? apiEngines[0] ?? null;
  const apiSchema: Record<string, ParamSchema> = {};
  if (selectedApiEngine?.api_model) {
    for (const key of selectedApiEngine.api_model.params) {
      const schema = selectedApiEngine.params[key];
      if (schema) apiSchema[key] = schema;
    }
  }
  const apiDefaults = defaultsForSchema(apiSchema);
  const apiValues =
    apiConfig && selectedApiEngine && apiConfig.engineId === selectedApiEngine.id
      ? apiConfig.values
      : apiDefaults;

  const applyList = useCallback((res: ModelsResponse) => {
    setModels(res.models);
    setEngines(res.engines);
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      applyList(await listModels());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [applyList]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        // Scan the engines directory first so a newly installed engine (e.g. the
        // summarization engine) appears without restarting the host.
        const scanned = await scanEngines();
        if (!cancelled) {
          setEngineErrors(scanned.errors);
          setFullEngines(scanned.engines);
        }
      } catch {
        // An older host or a scan error must not block loading the model list.
      }
      try {
        const res = await listModels();
        if (!cancelled) applyList(res);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [applyList]);

  // poll while a download/install is active
  const anyActive = models.some(
    (m) =>
      m.active ||
      m.state.state === 'downloading' ||
      m.state.state === 'queued' ||
      (m.addons ?? []).some(
        (a) => a.active || a.state.state === 'downloading' || a.state.state === 'queued',
      ),
  );
  useEffect(() => {
    if (!anyActive) return;
    const id = window.setInterval(() => {
      void refresh();
    }, 700);
    return () => window.clearInterval(id);
  }, [anyActive, refresh]);

  function setMessage(key: string, ok: boolean, text: string) {
    setMessages((prev) => ({ ...prev, [key]: { ok, text } }));
  }

  async function rescanEngines() {
    setScanning(true);
    try {
      const res = await scanEngines();
      setEngineErrors(res.errors);
      setFullEngines(res.engines);
      await refresh();
      const invalid = Object.entries(res.errors);
      if (invalid.length > 0) {
        setAddMessage({
          ok: false,
          text: `برخی هسته‌ها نامعتبرند: ${invalid.map(([k, v]) => `${k}: ${v}`).join(' | ')}`,
        });
      } else {
        setAddMessage({ ok: true, text: `فهرست هسته‌ها اسکن شد (${res.engines.length} هسته).` });
      }
    } catch (e) {
      setAddMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setScanning(false);
    }
  }

  async function handleHfPreview() {
    if (!hfUrl.trim()) {
      setAddMessage({ ok: false, text: 'لینک هاگینگ‌فیس را وارد کنید.' });
      return;
    }
    setBusy('add:hf-preview');
    setAddMessage(null);
    try {
      const preview = await previewHfModel(hfUrl.trim());
      setHfPreview(preview);
      setHfModelId((cur) => cur.trim() || preview.suggested_model_id);
    } catch (e) {
      setHfPreview(null);
      setAddMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function handleHfInstall() {
    if (!hfPreview) return;
    const engine = selectedHfEngine;
    const modelId = hfModelId.trim();
    if (!engine || !modelId) {
      setAddMessage({ ok: false, text: 'هسته و شناسه مدل را مشخص کنید.' });
      return;
    }
    setBusy('add:hf-install');
    setAddMessage(null);
    try {
      await installHfModel(hfUrl.trim(), engine, modelId);
      setAddMessage({
        ok: true,
        text: `دانلود و نصب «${modelId}» شروع شد؛ پیشرفت را در فهرست پایین ببینید.`,
      });
      setHfPreview(null);
      setHfUrl('');
      setHfModelId('');
      await refresh();
    } catch (e) {
      setAddMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function handleZipInstall() {
    const engine = selectedZipEngine;
    if (!engine) {
      setAddMessage({ ok: false, text: 'هسته را انتخاب کنید.' });
      return;
    }
    const file = zipFileRef.current?.files?.[0] ?? null;
    const modelId = zipModelId.trim() || null;
    if (!file && !zipSourcePath.trim()) {
      setAddMessage({ ok: false, text: 'فایل zip را انتخاب کنید یا مسیر آن را وارد کنید.' });
      return;
    }
    setBusy('add:zip-install');
    setAddMessage(null);
    try {
      const st = file
        ? await installModelZipUpload(engine, modelId, file)
        : await installModelZipPath(engine, modelId, zipSourcePath.trim());
      setAddMessage({
        ok: true,
        text: `مدل «${st.model_id}» نصب شد (${st.files.length} فایل، ${formatBytes(st.total_bytes)}).`,
      });
      setZipModelId('');
      setZipSourcePath('');
      if (zipFileRef.current) zipFileRef.current.value = '';
      await refresh();
    } catch (e) {
      setAddMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function handleFileInstall() {
    const engine = selectedFileEngine;
    if (!engine) {
      setAddMessage({ ok: false, text: 'هسته را انتخاب کنید.' });
      return;
    }
    const file = fileModelRef.current?.files?.[0] ?? null;
    const modelId = fileModelId.trim() || null;
    const sourcePath = fileSourcePath.trim();
    if (!file && !sourcePath) {
      setAddMessage({ ok: false, text: 'فایل مدل را انتخاب کنید یا مسیر آن را وارد کنید.' });
      return;
    }
    setBusy('add:file-install');
    setAddMessage(null);
    try {
      const st = file
        ? await installModelFileUpload(engine, modelId, file)
        : await installModelFilePath(engine, modelId, sourcePath);
      setAddMessage({
        ok: true,
        text: `مدل «${st.model_id}» نصب شد (${st.files.length} فایل، ${formatBytes(st.total_bytes)}).`,
      });
      setFileModelId('');
      setFileSourcePath('');
      if (fileModelRef.current) fileModelRef.current.value = '';
      await refresh();
    } catch (e) {
      setAddMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function handleApiInstall() {
    const engine = selectedApiEngine;
    if (!engine?.api_model) {
      setAddMessage({ ok: false, text: 'هسته‌ای با پشتیبانی مدل API انتخاب کنید.' });
      return;
    }
    const missing = engine.api_model.required.filter((key) => {
      const value = apiValues[key];
      return value === undefined || value === null || (typeof value === 'string' && !value.trim());
    });
    if (missing.length > 0) {
      const labels = missing.map((key) => {
        const schema = engine.params[key];
        return schema ? paramLabel(key, schema) : key;
      });
      setAddMessage({ ok: false, text: `فیلدهای الزامی را پر کنید: ${labels.join('، ')}` });
      return;
    }
    setBusy('add:api-install');
    setAddMessage(null);
    try {
      const st = await installApiModel(
        engine.id,
        apiModelId.trim() || null,
        cleanDefaultsParams(engine, apiValues),
      );
      setAddMessage({
        ok: true,
        text: `مدل API «${st.model_id}» اضافه شد و در انتخابگر مدل بخش‌ها در دسترس است.`,
      });
      setApiModelId('');
      setApiConfig(null);
      await refresh();
    } catch (e) {
      setAddMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function handleDownload(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    setBusy(key);
    try {
      await downloadModel(m.engine_id, m.model_id);
      setMessage(key, true, 'دانلود در پس‌زمینه شروع شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    if (!window.confirm(`مدل «${m.model_id}» و فایل‌هایش حذف شود؟`)) return;
    setBusy(key);
    try {
      await deleteInstalledModel(m.engine_id, m.model_id);
      setMessage(key, true, 'مدل حذف شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleAddonDownload(m: ModelStatus, addon: ModelAddonStatus) {
    const key = `addon:${m.engine_id}/${m.model_id}/${addon.id}`;
    setBusy(key);
    try {
      await downloadModelAddon(m.engine_id, m.model_id, addon.id);
      setMessage(key, true, 'دانلود بستهٔ زبان شروع شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleAddonRemove(m: ModelStatus, addon: ModelAddonStatus) {
    const key = `addon:${m.engine_id}/${m.model_id}/${addon.id}`;
    if (!window.confirm(`بستهٔ زبان «${addon.name}» (${addon.id}) حذف شود؟`)) return;
    setBusy(key);
    try {
      await deleteModelAddon(m.engine_id, m.model_id, addon.id);
      setMessage(key, true, 'بستهٔ زبان حذف شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleImportPath(m: ModelStatus, f: ModelFileStatus) {
    const key = `${m.engine_id}/${m.model_id}/${f.name}`;
    const source = (pathInputs[key] ?? '').trim();
    if (!source) {
      setMessage(key, false, 'مسیر فایل محلی را وارد کنید.');
      return;
    }
    setBusy(key);
    try {
      await importModel(m.engine_id, m.model_id, f.name, source);
      setMessage(key, true, 'فایل وارد شد و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleUpload(m: ModelStatus, f: ModelFileStatus) {
    const key = `${m.engine_id}/${m.model_id}/${f.name}`;
    const input = fileInputs.current[key];
    const file = input?.files?.[0];
    if (!file) {
      setMessage(key, false, 'ابتدا فایل را انتخاب کنید.');
      return;
    }
    setBusy(key);
    try {
      await importModelUpload(m.engine_id, m.model_id, file, f.name);
      setMessage(key, true, 'فایل آپلود، وارد و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(key, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleZipPath(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    const source = (zipPathInputs[key] ?? '').trim();
    if (!source) {
      setMessage(`zip:${key}`, false, 'مسیر فایل zip را وارد کنید.');
      return;
    }
    setBusy(`zip:${key}`);
    try {
      await importModelZip(m.engine_id, m.model_id, source);
      setMessage(`zip:${key}`, true, 'بسته مدل نصب و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(`zip:${key}`, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handleZipUpload(m: ModelStatus) {
    const key = `${m.engine_id}/${m.model_id}`;
    const input = zipInputs.current[key];
    const file = input?.files?.[0];
    if (!file) {
      setMessage(`zip:${key}`, false, 'ابتدا فایل zip را انتخاب کنید.');
      return;
    }
    setBusy(`zip:${key}`);
    try {
      await importModelZipUpload(m.engine_id, m.model_id, file);
      setMessage(`zip:${key}`, true, 'بسته مدل آپلود، نصب و تأیید شد.');
      await refresh();
    } catch (e) {
      setMessage(`zip:${key}`, false, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  function engineOptions() {
    const kinds = [...new Set(engines.map((e) => e.kind))].sort(
      (a, b) => SECTION_ORDER.indexOf(a) - SECTION_ORDER.indexOf(b),
    );
    return kinds.map((kind) => (
      <optgroup key={kind} label={sectionLabel(kind)}>
        {engines
          .filter((e) => e.kind === kind)
          .map((e) => (
            <option key={e.id} value={e.id}>
              {e.id}
            </option>
          ))}
      </optgroup>
    ));
  }

  function renderCard(m: ModelStatus) {
    const badge = statusBadge(m);
    const modelKey = `${m.engine_id}/${m.model_id}`;
    const isApiModel = m.source === 'api';
    const partial = m.files.reduce((s, f) => s + f.partial_bytes, 0);
    const src = sourceBadge(m);
    // `state.downloaded_bytes` already includes the bytes of the file being downloaded (written
    // by the host's progress reporter); adding `partial_bytes` again counted them twice.
    const downloadedBytes = Math.min(m.total_bytes, m.state.downloaded_bytes ?? 0);
    const downloadPercent =
      m.total_bytes > 0 ? Math.min(100, (downloadedBytes / m.total_bytes) * 100) : 0;
    const addons = m.addons ?? [];
    const installedAddons = addons.filter((a) => a.complete).length;
    const search = (addonSearch[modelKey] ?? '').trim().toLowerCase();
    const visibleAddons = search
      ? addons.filter(
          (a) =>
            a.id.toLowerCase().includes(search) || a.name.toLowerCase().includes(search),
        )
      : addons;
    return (
      <section key={modelKey} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="text-base font-semibold">
            {m.name ?? m.model_id}{' '}
            <span className="font-mono text-sm text-slate-500" dir="ltr">
              {m.engine_id}/{m.model_id}
            </span>
          </h4>
          {m.default && (
            <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-white">پیش‌فرض</span>
          )}
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
          <span className={`rounded px-2 py-0.5 text-xs ${src.cls}`}>{src.label}</span>
          {!isApiModel && (
            <span className="text-xs text-slate-500">حجم کل: {formatBytes(m.total_bytes)}</span>
          )}
        </div>

        <dl className="mt-3 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
          <div>
            <dt className="inline text-slate-500">لایسنس: </dt>
            <dd className="inline">{m.license ?? '—'}</dd>
          </div>
          {m.source_url && (
            <div className="sm:col-span-2">
              <dt className="inline text-slate-500">
                {isApiModel ? 'آدرس API: ' : 'منبع: '}
              </dt>
              <dd className="inline break-all font-mono text-xs" dir="ltr">
                {m.source_url}
              </dd>
            </div>
          )}
          {!isApiModel && (
            <div className="sm:col-span-2">
              <dt className="inline text-slate-500">مسیر ذخیره: </dt>
              <dd className="inline font-mono text-xs" dir="ltr">
                {m.dir}
              </dd>
            </div>
          )}
        </dl>

        {m.state.state === 'error' && m.state.error && (
          <div className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700">
            آخرین خطا: {m.state.error}
          </div>
        )}
        {m.problem && (
          <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
            مشکل فایل‌ها: {m.problem}
          </div>
        )}

        {m.active && (
          <div className="mt-3">
            <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
              <div
                className="h-full bg-sky-500 transition-all"
                style={{ width: `${downloadPercent}%` }}
              />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {formatBytes(downloadedBytes)} از {formatBytes(m.total_bytes)} (
              {downloadPercent.toFixed(1)}%)
            </div>
          </div>
        )}

        {partial > 0 && !m.active && (
          <div className="mt-3 text-xs text-amber-700">
            فایل ناقص موجود است ({formatBytes(partial)}). دانلود از همان‌جا ادامه پیدا می‌کند.
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isApiModel && (
            <button
              type="button"
              disabled={busy === modelKey || m.active || m.complete}
              onClick={() => void handleDownload(m)}
              className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {m.active
                ? 'در حال دانلود…'
                : m.complete
                  ? 'دانلود شده است'
                  : partial > 0 || m.state.state === 'error'
                    ? 'ادامه / تلاش مجدد دانلود'
                    : 'دانلود مدل'}
            </button>
          )}
          {m.complete && (
            <span className="text-sm text-emerald-700">
              مدل آماده استفاده در بخش‌های پردازش است.
            </span>
          )}
          {m.custom && (
            <button
              type="button"
              disabled={busy === modelKey || m.active}
              onClick={() => void handleDelete(m)}
              className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:border-red-600 disabled:opacity-50"
            >
              حذف مدل
            </button>
          )}
          {messages[modelKey] && (
            <span
              className={`text-sm ${messages[modelKey].ok ? 'text-emerald-700' : 'text-red-700'}`}
            >
              {messages[modelKey].text}
            </span>
          )}
        </div>

        <details className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            {isApiModel ? 'تنظیمات API' : `فایل‌ها (${m.files.length})`}
          </summary>
          <div className="mt-3 space-y-3">
            {isApiModel && m.api_config && (
              <dl className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                {Object.entries(m.api_config).map(([key, value]) => {
                  const schema = fullEngines.find((e) => e.id === m.engine_id)?.params[key];
                  const label = schema ? paramLabel(key, schema) : key;
                  return (
                    <div key={key}>
                      <dt className="inline text-slate-500">{label}: </dt>
                      <dd className="inline break-all font-mono text-xs" dir="ltr">
                        {String(value ?? '')}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
            {m.files.map((f) => {
              const fkey = `${modelKey}/${f.name}`;
              const fb = fileBadge(f);
              const msg = messages[fkey];
              return (
                <div key={f.name} className="rounded border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono" dir="ltr">
                      {f.name}
                    </span>
                    {f.gz && (
                      <span className="rounded bg-violet-100 px-1.5 py-0.5 text-xs text-violet-800">
                        gz
                      </span>
                    )}
                    <span className={`text-xs font-medium ${fb.cls}`}>{fb.label}</span>
                    <span className="text-xs text-slate-500">
                      حجم: {formatBytes(f.size ?? null)} / {formatBytes(f.expected_size)}
                    </span>
                  </div>
                  {f.problem && <div className="mt-1 text-xs text-red-700">{f.problem}</div>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="/path/to/local/file"
                      value={pathInputs[fkey] ?? ''}
                      onChange={(e) => setPathInputs((p) => ({ ...p, [fkey]: e.target.value }))}
                      className="min-w-56 flex-1 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy === fkey}
                      onClick={() => void handleImportPath(m, f)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                    >
                      ورود از مسیر محلی
                    </button>
                    <input
                      ref={(el) => {
                        fileInputs.current[fkey] = el;
                      }}
                      type="file"
                      className="max-w-56 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy === fkey}
                      onClick={() => void handleUpload(m, f)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
                    >
                      ورود از فایل (مرورگر)
                    </button>
                  </div>
                  {msg && (
                    <div
                      className={`mt-2 rounded p-2 text-xs ${
                        msg.ok
                          ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border border-red-300 bg-red-50 text-red-700'
                      }`}
                    >
                      {msg.text}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </details>

        {addons.length > 0 && (
          <details className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
            <summary className="cursor-pointer text-sm font-semibold">
              بسته‌های زبانی ({installedAddons} از {addons.length} نصب‌شده)
            </summary>
            <div className="mt-3 space-y-2">
              <input
                type="search"
                value={addonSearch[modelKey] ?? ''}
                onChange={(e) =>
                  setAddonSearch((prev) => ({ ...prev, [modelKey]: e.target.value }))
                }
                placeholder="جست‌وجوی زبان با کد یا نام…"
                className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
              />
              {visibleAddons.length === 0 ? (
                <p className="text-xs text-slate-500">زبانی با این جست‌وجو پیدا نشد.</p>
              ) : (
                <ul className="max-h-96 space-y-1 overflow-auto">
                  {visibleAddons.map((a) => {
                    const akey = `addon:${modelKey}/${a.id}`;
                    const badge = addonBadge(a);
                    const aActive =
                      a.active || a.state.state === 'downloading' || a.state.state === 'queued';
                    const doneBytes = Math.min(a.total_bytes, a.state.downloaded_bytes ?? 0);
                    const pct =
                      a.total_bytes > 0 ? Math.min(100, (doneBytes / a.total_bytes) * 100) : 0;
                    const hasFiles = a.files.some((f) => f.present || f.partial_bytes > 0);
                    const msg = messages[akey];
                    return (
                      <li key={a.id} className="rounded border border-slate-200 bg-white p-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-medium">{a.name}</span>
                          <span className="font-mono text-xs text-slate-500" dir="ltr">
                            {a.id}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-xs text-slate-500">
                            {formatBytes(a.total_bytes)}
                          </span>
                          <span className="ms-auto flex flex-wrap items-center gap-1">
                            {!a.complete && (
                              <button
                                type="button"
                                disabled={busy === akey || aActive}
                                onClick={() => void handleAddonDownload(m, a)}
                                className="rounded bg-slate-800 px-2 py-0.5 text-xs text-white hover:bg-slate-700 disabled:opacity-50"
                              >
                                {aActive
                                  ? 'در حال دانلود…'
                                  : a.installed || hasFiles || a.state.state === 'error'
                                    ? 'ادامه / تلاش مجدد'
                                    : 'دریافت'}
                              </button>
                            )}
                            {(a.installed || hasFiles) && (
                              <button
                                type="button"
                                disabled={busy === akey || aActive}
                                onClick={() => void handleAddonRemove(m, a)}
                                className="rounded border border-red-300 px-2 py-0.5 text-xs text-red-700 hover:border-red-600 disabled:opacity-50"
                              >
                                حذف
                              </button>
                            )}
                          </span>
                        </div>
                        {aActive && (
                          <div className="mt-2">
                            <div className="h-1.5 w-full overflow-hidden rounded bg-slate-200">
                              <div
                                className="h-full bg-sky-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="mt-1 text-[11px] text-slate-500">
                              {formatBytes(doneBytes)} از {formatBytes(a.total_bytes)} (
                              {pct.toFixed(1)}%)
                            </div>
                          </div>
                        )}
                        {a.problem && (
                          <div className="mt-1 text-xs text-red-700">{a.problem}</div>
                        )}
                        {a.state.state === 'error' && a.state.error && (
                          <div className="mt-1 text-xs text-red-700">
                            آخرین خطا: {a.state.error}
                          </div>
                        )}
                        {msg && (
                          <div
                            className={`mt-1 text-xs ${
                              msg.ok ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {msg.text}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </details>
        )}

        {!m.custom && (
          <details className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
            <summary className="cursor-pointer text-xs text-slate-600">
              نصب پیشرفته model pack (zip دقیقاً مطابق manifest)
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                dir="ltr"
                placeholder="/path/to/model-pack.zip"
                value={zipPathInputs[modelKey] ?? ''}
                onChange={(e) => setZipPathInputs((p) => ({ ...p, [modelKey]: e.target.value }))}
                className="min-w-56 flex-1 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
              />
              <button
                type="button"
                disabled={busy === `zip:${modelKey}`}
                onClick={() => void handleZipPath(m)}
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
              >
                نصب از مسیر zip
              </button>
              <input
                ref={(el) => {
                  zipInputs.current[modelKey] = el;
                }}
                type="file"
                accept=".zip,application/zip"
                className="max-w-56 text-xs"
              />
              <button
                type="button"
                disabled={busy === `zip:${modelKey}`}
                onClick={() => void handleZipUpload(m)}
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:border-slate-600 disabled:opacity-50"
              >
                نصب از فایل zip (مرورگر)
              </button>
            </div>
            {messages[`zip:${modelKey}`] && (
              <div
                className={`mt-2 rounded p-2 text-xs ${
                  messages[`zip:${modelKey}`].ok
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border border-red-300 bg-red-50 text-red-700'
                }`}
              >
                {messages[`zip:${modelKey}`].text}
              </div>
            )}
          </details>
        )}
      </section>
    );
  }

  // section (kind) -> models
  const byKind = new Map<string, ModelStatus[]>();
  for (const m of models) {
    const k = modelSection(m, engines);
    const list = byKind.get(k) ?? [];
    list.push(m);
    byKind.set(k, list);
  }
  // the model categories always appear in a fixed order (stt, tts, denoise, ocr, summarize,
  // translate); any unexpected extra kind is appended at the end
  const extraKinds = [...byKind.keys()]
    .filter((k) => !SECTION_ORDER.includes(k as EngineDescriptor['kind']))
    .sort();
  const sectionKinds: string[] = [...SECTION_ORDER, ...extraKinds];
  const sections = sectionKinds.map((kind) => ({
    kind,
    models: byKind.get(kind) ?? [],
  }));

  return (
    <Layout
      title="مدل‌ها"
      subtitle="افزودن مدل با فایل مدل محلی (مثل GGUF)، لینک هاگینگ‌فیس یا فایل ZIP، و وضعیت مدل‌های هسته‌ها در دسته‌های «صدا به متن»، «متن به صدا»، «نویز کنسلینگ»، «تصویر به متن»، «خلاصه‌سازی» و «ترجمه». دانلود فقط با کلیک شما شروع می‌شود."
      currentPath="/models"
    >
      {error && (
        <div className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">
          خطا در دریافت فهرست مدل‌ها: {error}
        </div>
      )}

      {Object.keys(engineErrors).length > 0 && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          هسته‌های نامعتبر: {Object.entries(engineErrors).map(([k, v]) => `${k}: ${v}`).join(' | ')}
        </div>
      )}

      {/* ------------------------------------------------ add model */}
      <section className="mb-6 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">افزودن مدل</h2>
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAddTab('hf')}
            className={`rounded px-3 py-1.5 text-sm ${
              addTab === 'hf' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white'
            }`}
          >
            از لینک هاگینگ‌فیس
          </button>
          <button
            type="button"
            onClick={() => setAddTab('zip')}
            className={`rounded px-3 py-1.5 text-sm ${
              addTab === 'zip' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white'
            }`}
          >
            فایل ZIP
          </button>
          <button
            type="button"
            onClick={() => setAddTab('file')}
            className={`rounded px-3 py-1.5 text-sm ${
              addTab === 'file' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white'
            }`}
          >
            فایل مدل (GGUF)
          </button>
          <button
            type="button"
            onClick={() => setAddTab('api')}
            className={`rounded px-3 py-1.5 text-sm ${
              addTab === 'api' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white'
            }`}
          >
            از API
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => void rescanEngines()}
            className="ms-auto rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600 disabled:opacity-50"
          >
            {scanning ? 'در حال اسکن…' : 'اسکن مجدد هسته‌ها'}
          </button>
        </div>

        {engines.length === 0 && (
          <div className="mb-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
            هیچ هسته‌ای نصب نیست؛ برای افزودن مدل اول باید حداقل یک هسته در پوشه engines باشد.
          </div>
        )}

        {addTab === 'hf' && (
          <div>
            <p className="mb-2 text-xs text-slate-500">
              لینک مدل یا پوشه در هاگینگ‌فیس را بچسبانید (قالب:{' '}
              <span dir="ltr" className="font-mono">
                https://huggingface.co/&lt;owner&gt;/&lt;repo&gt;/tree/&lt;rev&gt;/&lt;folder&gt;
              </span>
              ). فایل‌ها به commit ثابت می‌شوند و SHA-256 (یا git blob) تأیید می‌شود. مدل‌های رسمی
              manifest (مثل pokka-q8) از قبل در فهرست پایین با دکمه «دانلود» هستند. فقط مخازن عمومی.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                dir="ltr"
                placeholder="https://huggingface.co/<owner>/<repo>/tree/<rev>/<folder>"
                value={hfUrl}
                onChange={(e) => {
                  setHfUrl(e.target.value);
                  setHfPreview(null);
                }}
                className="min-w-72 flex-1 rounded border border-slate-300 px-2 py-1.5 font-mono text-sm"
              />
              <button
                type="button"
                disabled={busy === 'add:hf-preview' || !hfUrl.trim()}
                onClick={() => void handleHfPreview()}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-600 disabled:opacity-50"
              >
                {busy === 'add:hf-preview' ? 'در حال بررسی…' : 'بررسی'}
              </button>
            </div>
            {hfPreview && (
              <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3 text-sm">
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  <div>
                    <span className="text-slate-500">مخزن: </span>
                    <span className="font-mono" dir="ltr">
                      {hfPreview.repo}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">commit: </span>
                    <span className="font-mono" dir="ltr">
                      {hfPreview.commit.slice(0, 12)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">پوشه: </span>
                    <span className="font-mono" dir="ltr">
                      {hfPreview.subdir || '/'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">فایل‌ها: </span>
                    {hfPreview.files.length} فایل، {formatBytes(hfPreview.total_bytes)}
                  </div>
                  {hfPreview.license && (
                    <div>
                      <span className="text-slate-500">لایسنس کارت مدل: </span>
                      {hfPreview.license}
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-600">بخش و هسته</span>
                    <select
                      dir="ltr"
                      value={selectedHfEngine}
                      onChange={(e) => setHfEngine(e.target.value)}
                      className="min-w-40 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                    >
                      {engineOptions()}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-600">شناسه مدل</span>
                    <input
                      type="text"
                      dir="ltr"
                      value={hfModelId}
                      onChange={(e) => setHfModelId(e.target.value)}
                      className="min-w-48 rounded border border-slate-300 px-2 py-1 font-mono text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={
                      busy === 'add:hf-install' ||
                      !selectedHfEngine ||
                      !hfModelId.trim() ||
                      hfManifestCollision
                    }
                    onClick={() => void handleHfInstall()}
                    className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {busy === 'add:hf-install' ? 'در حال شروع…' : 'دانلود و نصب'}
                  </button>
                </div>
                {hfManifestCollision && (
                  <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                    این شناسه مدل در manifest هسته «{selectedHfEngine}» هست؛ از دکمه «دانلود» همان
                    کارت در فهرست پایین استفاده کنید یا شناسه دیگری بدهید.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {addTab === 'zip' && (
          <div>
            <p className="mb-2 text-xs text-slate-500">
              فایل zip باید محتویات پوشه مدل را در ریشه یا زیر یک پوشه داشته باشد (مثلاً{' '}
              <span dir="ltr" className="font-mono">
                pokka-q8/config.json
              </span>
              ). فایل{' '}
              <span dir="ltr" className="font-mono">
                model.json
              </span>{' '}
              اختیاری است:{' '}
              <span dir="ltr" className="font-mono">
                {'{"id","name","engine","license"}'}
              </span>
              .
            </p>
            {selectedZipKind === 'translate' && (
              <p className="mb-2 rounded border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900">
                برای مدل سفارشی ترجمه، فایل‌های <span dir="ltr" className="font-mono">core.ttpack</span>{' '}
                و برای هر زبان <span dir="ltr" className="font-mono">&lt;lang&gt;.ttpack</span>،{' '}
                <span dir="ltr" className="font-mono">&lt;lang&gt;_in.ttpack</span> و{' '}
                <span dir="ltr" className="font-mono">&lt;lang&gt;_out.ttpack</span> را در zip قرار دهید.
              </p>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">فایل zip</span>
                <input
                  ref={zipFileRef}
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && !zipModelId.trim()) {
                      setZipModelId(f.name.replace(/\.zip$/i, ''));
                    }
                  }}
                  className="max-w-60 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">یا مسیر فایل روی سرور</span>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="/path/to/model.zip"
                  value={zipSourcePath}
                  onChange={(e) => setZipSourcePath(e.target.value)}
                  className="min-w-56 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">بخش و هسته</span>
                <select
                  dir="ltr"
                  value={selectedZipEngine}
                  onChange={(e) => setZipEngine(e.target.value)}
                  className="min-w-40 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  {engineOptions()}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">شناسه مدل (اختیاری)</span>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="از model.json یا نام فایل"
                  value={zipModelId}
                  onChange={(e) => setZipModelId(e.target.value)}
                  className="min-w-44 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
              </label>
              <button
                type="button"
                disabled={busy === 'add:zip-install' || !selectedZipEngine || zipManifestCollision}
                onClick={() => void handleZipInstall()}
                className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {busy === 'add:zip-install' ? 'در حال نصب…' : 'نصب'}
              </button>
            </div>
            {zipModelId.trim() && zipManifestCollision && (
              <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                این شناسه مدل در manifest هسته «{selectedZipEngine}» هست؛ شناسه دیگری بدهید (یا برای
                مدل manifest از «نصب پیشرفته model pack» داخل کارت همان مدل استفاده کنید).
              </div>
            )}
          </div>
        )}

        {addTab === 'file' && (
          <div>
            {!hasSummarizeEngine && (
              <div className="mb-3 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                هستهٔ خلاصه‌سازی در فهرست نیست؛ ابتدا با دستور{' '}
                <span dir="ltr" className="font-mono">
                  ./install-engines.sh llm-api llama
                </span>{' '}
                هسته‌ها را نصب کنید (برای llama به cmake و کامپایلر C++ نیاز است) و سپس «اسکن مجدد
                هسته‌ها» را بزنید.
              </div>
            )}
            <p className="mb-2 text-xs text-slate-500">
              فایل مدل را مستقیم از مرورگر انتخاب یا مسیر آن را روی سرور وارد کنید؛ نیازی به zip
              نیست (مثلاً فایل{' '}
              <span dir="ltr" className="font-mono">
                .gguf
              </span>{' '}
              برای هسته خلاصه‌سازی). مدل به‌عنوان مدل سفارشی همان هسته ثبت می‌شود و در
              انتخابگر مدل صفحه‌ها دیده می‌شود؛ فایل‌های تا ۸ گیگابایت پشتیبانی می‌شوند.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">فایل مدل</span>
                <input
                  ref={fileModelRef}
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && !fileModelId.trim()) {
                      const stem = f.name
                        .replace(/\.[^.]+$/, '')
                        .replace(/[^A-Za-z0-9._-]+/g, '-')
                        .replace(/^[-._]+|[-._]+$/g, '');
                      if (stem) setFileModelId(stem);
                    }
                  }}
                  className="max-w-60 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">یا مسیر فایل روی سرور</span>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="/path/to/model.gguf"
                  value={fileSourcePath}
                  onChange={(e) => setFileSourcePath(e.target.value)}
                  className="min-w-56 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">بخش و هسته</span>
                <select
                  dir="ltr"
                  value={selectedFileEngine}
                  onChange={(e) => setFileEngine(e.target.value)}
                  className="min-w-40 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  {engineOptions()}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-600">شناسه مدل (اختیاری)</span>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="خودکار از نام فایل"
                  value={fileModelId}
                  onChange={(e) => setFileModelId(e.target.value)}
                  className="min-w-44 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
              </label>
              <button
                type="button"
                disabled={
                  busy === 'add:file-install' || !selectedFileEngine || fileManifestCollision
                }
                onClick={() => void handleFileInstall()}
                className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {busy === 'add:file-install' ? 'در حال نصب…' : 'نصب فایل مدل'}
              </button>
            </div>
            {fileModelId.trim() && fileManifestCollision && (
              <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                این شناسه مدل در manifest هسته «{selectedFileEngine}» هست؛ شناسه دیگری بدهید.
              </div>
            )}
          </div>
        )}

        {addTab === 'api' && (
          <div>
            <p className="mb-2 text-xs text-slate-500">
              مدلی را که روی یک API سازگار با OpenAI (سرور محلی مثل Ollama/llama.cpp server یا یک
              سرویس ابری) در دسترس است تعریف کنید. تنظیمات اتصال همراه مدل ذخیره می‌شود و مدل
              مثل مدل‌های دیگر در فهرست و انتخابگر مدل بخش‌ها ظاهر می‌شود.
            </p>
            {apiEngines.length === 0 ? (
              <div className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                هیچ هسته‌ای در manifest خود پشتیبانی از مدل API را اعلام نکرده است. هستهٔ خلاصه‌سازی
                (مثل <span dir="ltr" className="font-mono">llm-api</span>) را نصب و «اسکن مجدد
                هسته‌ها» را بزنید.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-600">بخش و هسته</span>
                    <select
                      dir="ltr"
                      value={selectedApiEngine?.id ?? ''}
                      onChange={(e) => setApiEngine(e.target.value)}
                      className="min-w-44 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                    >
                      {apiEngines.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.id} ({sectionLabel(e.kind)})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-600">شناسه مدل (اختیاری)</span>
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="خودکار از نام مدل"
                      value={apiModelId}
                      onChange={(e) => setApiModelId(e.target.value)}
                      className="min-w-44 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                  </label>
                </div>
                {selectedApiEngine && Object.keys(apiSchema).length > 0 && (
                  <ParamForm
                    schema={apiSchema}
                    values={apiValues}
                    onChange={(values) =>
                      setApiConfig({ engineId: selectedApiEngine.id, values })
                    }
                  />
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busy === 'add:api-install' || !selectedApiEngine}
                    onClick={() => void handleApiInstall()}
                    className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {busy === 'add:api-install' ? 'در حال افزودن…' : 'افزودن مدل API'}
                  </button>
                  <span className="text-xs text-slate-500">
                    مدل به‌عنوان مدل سفارشی همان هسته ثبت می‌شود؛ کلید API در پاسخ‌ها ماسک می‌شود.
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {addMessage && (
          <div
            className={`mt-3 rounded p-2 text-sm ${
              addMessage.ok
                ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border border-red-300 bg-red-50 text-red-700'
            }`}
          >
            {addMessage.text}
          </div>
        )}
      </section>

      {loading ? (
        <p className="text-slate-600">در حال بارگذاری…</p>
      ) : models.length === 0 ? (
        <p className="text-slate-600">هیچ هسته‌ای مدل اعلام نکرده است.</p>
      ) : (
        <>
          {sections.map((section) => (
            <section key={section.kind} className="mb-8">
              <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
                <h2 className="text-xl font-semibold">{sectionLabel(section.kind)}</h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  {section.models.length} مدل
                </span>
              </div>
              {section.models.length === 0 ? (
                <p className="text-sm text-slate-500">مدلی در این دسته ثبت نشده است.</p>
              ) : (
                <div className="space-y-4">{section.models.map((m) => renderCard(m))}</div>
              )}
            </section>
          ))}
        </>
      )}
    </Layout>
  );
}
