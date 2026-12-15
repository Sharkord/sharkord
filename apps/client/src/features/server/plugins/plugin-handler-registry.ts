type TPluginHandler = (data: unknown) => void;

const createPluginHandlerRegistry = (label: string) => {
  const handlers = new Map<string, Set<TPluginHandler>>();

  const on = (key: string, handler: TPluginHandler) => {
    const existing = handlers.get(key) ?? new Set<TPluginHandler>();

    existing.add(handler);
    handlers.set(key, existing);

    return () => {
      const current = handlers.get(key);

      if (!current) return;

      current.delete(handler);

      if (current.size === 0) {
        handlers.delete(key);
      }
    };
  };

  const dispatch = (key: string, data: unknown) => {
    const current = handlers.get(key);

    current?.forEach((handler) => {
      try {
        handler(data);
      } catch (error) {
        console.error(`Plugin ${label} (${key}) handler failed:`, error);
      }
    });
  };

  return { on, dispatch };
};

export { createPluginHandlerRegistry };
export type { TPluginHandler };
