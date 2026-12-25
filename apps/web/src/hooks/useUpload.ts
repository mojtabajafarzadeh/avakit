import { useCallback, useState } from 'react';
import { uploadFile } from '../api/client';
import type { Upload } from '../types/api';

export interface UseUploadResult {
  upload: Upload | null;
  fileName: string | null;
  uploading: boolean;
  error: string | null;
  select: (file: File | null) => Promise<Upload | null>;
  clear: () => void;
}

export function useUpload(): UseUploadResult {
  const [upload, setUpload] = useState<Upload | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const select = useCallback(async (file: File | null): Promise<Upload | null> => {
    if (!file) {
      setUpload(null);
      setFileName(null);
      setError(null);
      return null;
    }
    setUploading(true);
    setError(null);
    setFileName(file.name);
    try {
      const up = await uploadFile(file, file.type || undefined);
      setUpload(up);
      return up;
    } catch (e) {
      setUpload(null);
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setUploading(false);
    }
  }, []);

  const clear = useCallback(() => {
    setUpload(null);
    setFileName(null);
    setError(null);
  }, []);

  return { upload, fileName, uploading, error, select, clear };
}
