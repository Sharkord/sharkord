import {
  readServerStore,
  writeServerStore,
  type TMobileServer,
  type TServerStore
} from '@/helpers/server-store';
import { fetchServer } from '@sharkord/shared';
import { useCallback, useEffect, useState } from 'react';
import { SharkordNative } from '../../modules/sharkord-native';

export type TMediaKind = 'microphone' | 'camera';

export type TAddServerError = 'unreachable' | 'duplicate';

const updateServer = (
  store: TServerStore,
  id: string,
  changes: Partial<TMobileServer>
): TServerStore => ({
  ...store,
  servers: store.servers.map((server) =>
    server.id === id ? { ...server, ...changes } : server
  )
});

const MAX_RECENT_SERVERS = 3;

export const useServers = () => {
  const [store, setStore] = useState(readServerStore);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const { selectedId } = store;

  useEffect(() => {
    if (selectedId === null) return;

    setRecentIds((current) => {
      const others = current.filter((id) => id !== selectedId);

      return [selectedId, ...others].slice(0, MAX_RECENT_SERVERS);
    });
  }, [selectedId]);

  useEffect(() => {
    writeServerStore(store);
  }, [store]);

  useEffect(() => {
    const refresh = async (server: TMobileServer) => {
      const latest = await fetchServer(server.url, fetch);

      if (!latest || latest.id !== server.id) return;

      const { name, iconUrl } = latest;

      setStore((current) =>
        updateServer(current, server.id, { name, iconUrl })
      );
    };

    const { servers } = readServerStore();

    for (const server of servers) {
      refresh(server).catch(console.error);
    }
  }, []);

  const addServer = useCallback(
    async (url: string): Promise<TAddServerError | null> => {
      const server = await fetchServer(url, fetch);

      if (!server) {
        return 'unreachable';
      }

      const isDuplicate = store.servers.some(
        (saved) => saved.id === server.id || saved.url === server.url
      );

      if (isDuplicate) {
        return 'duplicate';
      }

      setStore((current) => ({
        servers: [
          ...current.servers,
          { ...server, isMicrophoneAllowed: false, isCameraAllowed: false }
        ],
        selectedId: server.id
      }));

      return null;
    },
    [store.servers]
  );

  const removeServer = useCallback(async ({ id, url }: TMobileServer) => {
    setStore((current) => {
      const servers = current.servers.filter((server) => server.id !== id);
      const [firstServer] = servers;
      const nextId = firstServer?.id ?? null;

      return {
        servers,
        selectedId: current.selectedId === id ? nextId : current.selectedId
      };
    });

    await SharkordNative.clearServerData(url);
  }, []);

  const selectServer = useCallback((id: string) => {
    setStore((current) => ({ ...current, selectedId: id }));
  }, []);

  const allowMedia = useCallback((id: string, kind: TMediaKind) => {
    const changes =
      kind === 'microphone'
        ? { isMicrophoneAllowed: true }
        : { isCameraAllowed: true };

    setStore((current) => updateServer(current, id, changes));
  }, []);

  return {
    ...store,
    recentIds,
    addServer,
    removeServer,
    selectServer,
    allowMedia
  };
};
