import { useEffect, useRef } from 'react';
import type { TPluginHandler } from './plugin-handler-registry';
import { usePluginId } from './plugin-id-context';

const usePluginHandler = (
  on: (key: string, handler: TPluginHandler) => () => void,
  handler: TPluginHandler,
  key?: string
) => {
  const pluginId = usePluginId();
  const handlerRef = useRef(handler);

  handlerRef.current = handler;

  useEffect(() => {
    if (!pluginId) return;

    return on(key ?? pluginId, (data) => handlerRef.current(data));
  }, [on, pluginId, key]);
};

export { usePluginHandler };
