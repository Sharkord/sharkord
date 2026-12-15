import { useChannelById } from '@/features/server/channels/hooks';
import { useCan, usePublicServerSettings } from '@/features/server/hooks';
import { uploadFile, type TUploadProgress } from '@/helpers/upload-file';
import { getTRPCClient } from '@/lib/trpc';
import { isPreviewable, Permission, type TTempFile } from '@sharkord/shared';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TDisplayItem = {
  id: string;
  name: string;
  size: number;
  extension: string;
  previewUrl?: string;
  progress?: number;
  file?: TTempFile;
};

const deleteTemporaryFile = async (fileId: string) => {
  try {
    const trpc = getTRPCClient();

    await trpc.files.deleteTemporary.mutate({ fileId });
  } catch {
    // the server expires temporary files if the connection has gone away.
  }
};

const useUploadFiles = (
  channelId: number,
  containerRef: RefObject<HTMLElement | null>,
  disabled: boolean = false
) => {
  const { t } = useTranslation('common');

  const [files, setFiles] = useState<TTempFile[]>([]);
  const filesRef = useRef<TTempFile[]>([]);
  const [uploadSpeed, setUploadSpeed] = useState(0);
  const loadedPerFileRef = useRef<Record<string, number>>({});
  const totalLoadedRef = useRef(0);
  const speedSampleRef = useRef<{ time: number; loaded: number }>({
    time: 0,
    loaded: 0
  });
  const [pendingUploads, setPendingUploads] = useState<TDisplayItem[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const previewUrlsRef = useRef<Record<string, string>>({});
  const [displayOrder, setDisplayOrder] = useState<string[]>([]);
  const pendingRef = useRef(new Map<string, TDisplayItem>());
  const nextId = useRef(0);
  const uploading = pendingUploads.length > 0;
  const uploadingSize = pendingUploads.reduce(
    (sum, item) => sum + item.size,
    0
  );
  const settings = usePublicServerSettings();
  const selectedChannel = useChannelById(channelId);
  const can = useCan();

  const isDmChannel = !!selectedChannel?.isDm;

  const canShareFilesInDirectMessages =
    !isDmChannel || !!settings?.storageFileSharingInDirectMessages;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const pending = pendingRef.current;

    return () => {
      for (const item of pending.values()) {
        if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }

      pending.clear();

      for (const url of Object.values(previewUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const takeAllowedFiles = useCallback(
    (filesToUpload: File[]) => {
      const maxFilesPerMessage =
        settings?.storageMaxFilesPerMessage ?? Number.MAX_SAFE_INTEGER;
      const remainingSlots =
        maxFilesPerMessage - filesRef.current.length - pendingRef.current.size;

      if (remainingSlots <= 0) {
        toast.warning(
          `Maximum attachments reached (${maxFilesPerMessage} per message).`
        );
        return [];
      }

      if (filesToUpload.length > remainingSlots) {
        const discardedCount = filesToUpload.length - remainingSlots;

        toast.warning(
          `${discardedCount} file${discardedCount > 1 ? 's were' : ' was'} ignored due to the per-message attachment limit.`
        );
      }

      return filesToUpload.slice(0, remainingSlots);
    },
    [settings?.storageMaxFilesPerMessage]
  );

  const removeFile = useCallback((id: string) => {
    const pending = pendingRef.current.get(id);

    if (pending) {
      pendingRef.current.delete(id);

      setPendingUploads((items) => items.filter((item) => item.id !== id));

      if (pending.previewUrl) {
        URL.revokeObjectURL(pending.previewUrl);
      }
    } else {
      const file = filesRef.current.find((item) => item.id === id);

      if (!file) return;

      filesRef.current = filesRef.current.filter((item) => item.id !== id);

      setFiles(filesRef.current);
      deleteTemporaryFile(id);

      const url = previewUrlsRef.current[id];

      if (url) {
        URL.revokeObjectURL(url);

        const next = { ...previewUrlsRef.current };

        delete next[id];

        previewUrlsRef.current = next;

        setPreviewUrls(next);
      }
    }

    setDisplayOrder((prev) => prev.filter((orderId) => orderId !== id));
  }, []);

  const clearFiles = useCallback(() => {
    for (const item of pendingRef.current.values()) {
      if (item.previewUrl) {
        URL.revokeObjectURL(item.previewUrl);
      }
    }

    for (const url of Object.values(previewUrlsRef.current)) {
      URL.revokeObjectURL(url);
    }

    pendingRef.current.clear();
    filesRef.current = [];
    previewUrlsRef.current = {};

    setFiles([]);
    setPendingUploads([]);
    setPreviewUrls({});
    setDisplayOrder([]);
    setUploadSpeed(0);
    loadedPerFileRef.current = {};
    totalLoadedRef.current = 0;
  }, []);

  const clearAttachments = useCallback(() => {
    for (const file of filesRef.current) {
      deleteTemporaryFile(file.id);
    }

    clearFiles();
  }, [clearFiles]);

  const checkUploadPermissions = useCallback(() => {
    if (disabled) return false;

    if (!settings?.storageUploadEnabled) {
      toast.warning(t('common:uploadsDisabled'));

      return false;
    }

    if (!canShareFilesInDirectMessages) {
      toast.warning(
        'File sharing in direct messages is disabled on this server.'
      );

      return false;
    }

    if (!can(Permission.UPLOAD_FILES)) {
      toast.error(t('common:noUploadPermission'));

      return false;
    }

    return true;
  }, [
    t,
    disabled,
    settings?.storageUploadEnabled,
    canShareFilesInDirectMessages,
    can
  ]);

  const openFileDialog = useCallback(() => {
    if (!checkUploadPermissions()) return;

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }, [checkUploadPermissions]);

  const processFiles = useCallback(
    async (filesToUpload: File[]) => {
      const allowed = takeAllowedFiles(filesToUpload);

      if (!allowed.length) return false;

      const maxFileSize =
        settings?.storageUploadMaxFileSize ?? Number.MAX_SAFE_INTEGER;
      const withinLimit: File[] = [];

      for (const file of allowed) {
        if (file.size > maxFileSize) {
          toast.error(`"${file.name}" exceeds the maximum file size limit.`);
        } else {
          withinLimit.push(file);
        }
      }

      if (!withinLimit.length) return false;

      if (!pendingRef.current.size) {
        setUploadSpeed(0);
        speedSampleRef.current = { time: Date.now(), loaded: 0 };
        loadedPerFileRef.current = {};
        totalLoadedRef.current = 0;
      }

      // create pending entries with preview URLs for each file
      const pendingEntries: TDisplayItem[] = withinLimit.map((file) => {
        const parts = file.name.split('.');
        const ext = parts.length > 1 ? `.${parts.pop()}` : '';

        return {
          id: `pending-${nextId.current++}`,
          name: file.name,
          size: file.size,
          extension: ext,
          previewUrl: isPreviewable(file)
            ? URL.createObjectURL(file)
            : undefined,
          progress: 0
        };
      });

      for (const entry of pendingEntries) {
        pendingRef.current.set(entry.id, entry);
      }

      setPendingUploads((prev) => [...prev, ...pendingEntries]);
      setDisplayOrder((prev) => [...prev, ...pendingEntries.map((p) => p.id)]);

      // upload all files in parallel
      const uploadPromises = withinLimit.map(async (file, i) => {
        const pendingId = pendingEntries[i].id;

        const onProgress = (progress: TUploadProgress) => {
          if (!pendingRef.current.has(pendingId)) return;

          setPendingUploads((prev) =>
            prev.map((p) =>
              p.id === pendingId ? { ...p, progress: progress.percent } : p
            )
          );

          const prevLoaded = loadedPerFileRef.current[pendingId] ?? 0;

          loadedPerFileRef.current[pendingId] = progress.loaded;
          totalLoadedRef.current += progress.loaded - prevLoaded;

          const now = Date.now();
          const sample = speedSampleRef.current;
          const elapsed = now - sample.time;

          if (elapsed >= 500) {
            const bytesPerSec =
              ((totalLoadedRef.current - sample.loaded) / elapsed) * 1000;

            setUploadSpeed(bytesPerSec);

            speedSampleRef.current = {
              time: now,
              loaded: totalLoadedRef.current
            };
          }
        };

        let result: TTempFile | undefined;

        try {
          result = await uploadFile(file, { onProgress });
        } catch {
          toast.error(t('uploadFailed'));
        }

        if (!pendingRef.current.delete(pendingId)) {
          if (result) {
            deleteTemporaryFile(result.id);
          }

          return false;
        }

        // remove this pending entry and immediately add completed file
        setPendingUploads((prev) => prev.filter((p) => p.id !== pendingId));

        if (!result) {
          const previewUrl = pendingEntries[i].previewUrl;

          if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
          }

          // remove from display order on failure
          setDisplayOrder((prev) => prev.filter((id) => id !== pendingId));

          return false;
        }

        // transfer preview URL to the completed file
        const previewUrl = pendingEntries[i].previewUrl;

        if (previewUrl) {
          previewUrlsRef.current = {
            ...previewUrlsRef.current,
            [result.id]: previewUrl
          };

          setPreviewUrls(previewUrlsRef.current);
        }

        // swap pendingId with real fileId in display order
        setDisplayOrder((prev) =>
          prev.map((id) => (id === pendingId ? result.id : id))
        );

        // add to files immediately so it appears right away
        filesRef.current = [...filesRef.current, result];

        setFiles(filesRef.current);

        return true;
      });

      const results = await Promise.all(uploadPromises);

      return results.some(Boolean);
    },
    [takeAllowedFiles, settings?.storageUploadMaxFileSize, t]
  );

  const addAttachment = useCallback(
    async (file: File) => {
      if (!(file instanceof File) || !checkUploadPermissions()) return false;

      return processFiles([file]);
    },
    [checkUploadPermissions, processFiles]
  );

  const onFileDialogChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const list = event.currentTarget.files;

      if (!list || list.length === 0) return;

      await processFiles(Array.from(list));
    },
    [processFiles]
  );

  useEffect(() => {
    const container = containerRef.current;

    if (!container || !settings?.storageUploadEnabled || disabled) return;

    const handlePaste = async (event: ClipboardEvent) => {
      const items = event.clipboardData?.items ?? [];
      const hasFiles = Array.from(items).some((item) => item.kind === 'file');

      if (hasFiles && !checkUploadPermissions()) return;

      const filesToUpload: File[] = [];

      for (let i = 0; i < items.length; i++) {
        if (items[i].kind !== 'file') continue;

        const pastedFile = items[i].getAsFile();

        if (!pastedFile) continue;

        filesToUpload.push(pastedFile);
      }

      await processFiles(filesToUpload);
    };

    const handleDrop = async (event: DragEvent) => {
      event.preventDefault();

      const items = event.dataTransfer?.items ?? [];
      const dFiles = event.dataTransfer?.files ?? [];
      const hasFiles =
        Array.from(items).some((item) => item.kind === 'file') ||
        dFiles.length > 0;

      if (hasFiles && !checkUploadPermissions()) return;

      const filesToUpload: File[] = [];

      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].kind === 'file') {
            const file = items[i].getAsFile();

            if (file) filesToUpload.push(file);
          }
        }
      } else {
        for (let i = 0; i < dFiles.length; i++) {
          filesToUpload.push(dFiles[i]);
        }
      }

      await processFiles(filesToUpload);
    };

    const handleDragOver = (event: DragEvent) => {
      event.preventDefault();
    };

    container.addEventListener('paste', handlePaste);
    container.addEventListener('dragover', handleDragOver);
    container.addEventListener('drop', handleDrop);

    return () => {
      container.removeEventListener('paste', handlePaste);
      container.removeEventListener('dragover', handleDragOver);
      container.removeEventListener('drop', handleDrop);
    };
  }, [
    checkUploadPermissions,
    settings?.storageUploadEnabled,
    disabled,
    containerRef,
    processFiles
  ]);

  const fileInputProps = useMemo(
    () => ({
      ref: fileInputRef,
      type: 'file' as const,
      multiple: true,
      onChange: onFileDialogChange,
      style: { display: 'none' }
    }),
    [onFileDialogChange]
  );

  const pendingMap = useMemo(() => {
    const map = new Map<string, TDisplayItem>();

    for (const p of pendingUploads) {
      map.set(p.id, p);
    }

    return map;
  }, [pendingUploads]);

  const filesMap = useMemo(() => {
    const map = new Map<string, TTempFile>();

    for (const f of files) {
      map.set(f.id, f);
    }

    return map;
  }, [files]);

  const displayItems: TDisplayItem[] = useMemo(() => {
    const items: TDisplayItem[] = [];

    for (const id of displayOrder) {
      const file = filesMap.get(id);

      if (file) {
        items.push({
          id: file.id,
          name: file.originalName,
          size: file.size,
          extension: file.extension,
          previewUrl: previewUrls[id],
          file
        });

        continue;
      }

      const pending = pendingMap.get(id);

      if (pending) {
        items.push(pending);
      }
    }

    return items;
  }, [displayOrder, filesMap, pendingMap, previewUrls]);

  return useMemo(
    () => ({
      files,
      displayItems,
      addAttachment,
      removeFile,
      clearAttachments,
      clearFiles,
      uploading,
      uploadingSize,
      uploadSpeed,
      openFileDialog,
      fileInputProps
    }),
    [
      files,
      displayItems,
      addAttachment,
      removeFile,
      clearAttachments,
      clearFiles,
      uploading,
      uploadingSize,
      uploadSpeed,
      openFileDialog,
      fileInputProps
    ]
  );
};

export { useUploadFiles, type TDisplayItem };
