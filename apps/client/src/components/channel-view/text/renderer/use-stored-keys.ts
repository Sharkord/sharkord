import {
  getLocalStorageItemAsJSON,
  LocalStorageKey,
  setLocalStorageItemAsJSON
} from '@/helpers/storage';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

const MAX_STORED_KEYS = 500;

const keysCache = new Map<LocalStorageKey, string[]>();
const subscribers = new Set<() => void>();

const readKeys = (storageKey: LocalStorageKey): string[] => {
  const cached = keysCache.get(storageKey);

  if (cached) return cached;

  const stored = getLocalStorageItemAsJSON<string[]>(storageKey, []);

  const keys = Array.isArray(stored) ? stored : [];

  keysCache.set(storageKey, keys);

  return keys;
};

const addKey = (storageKey: LocalStorageKey, key: string) => {
  const keys = readKeys(storageKey);

  if (keys.includes(key)) return;

  const updated = [...keys, key].slice(-MAX_STORED_KEYS);

  keysCache.set(storageKey, updated);

  setLocalStorageItemAsJSON(storageKey, updated);

  subscribers.forEach((callback) => callback());
};

const subscribe = (callback: () => void) => {
  subscribers.add(callback);

  return () => {
    subscribers.delete(callback);
  };
};

const useStoredKeys = (storageKey: LocalStorageKey) => {
  const getSnapshot = useCallback(() => readKeys(storageKey), [storageKey]);
  const keys = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const keySet = useMemo(() => new Set(keys), [keys]);

  const add = useCallback(
    (key: string) => addKey(storageKey, key),
    [storageKey]
  );

  return { keySet, add };
};

export { useStoredKeys };
