/** installed plugin status, including plugins that failed to start. */
export type TPluginApiInfo = {
  id: string;
  enabled: boolean;
  loaded: boolean;
  available: boolean;
};

/** a server plugin has published or withdrawn its API. */
export type TPluginApiChange = {
  pluginId: string;
  available: boolean;
};

type TUntypedApi = Record<string, (...args: unknown[]) => unknown>;

type TMethods<T> = Record<keyof T, (...args: never[]) => unknown>;

/** server-only calls and events between plugins on the same server. */
export type TPluginApi = {
  /** publishes named functions after loading succeeds. Call the returned function to withdraw them. */
  expose: <T extends TMethods<T>>(methods: T) => () => void;
  /** looks up a provider by manifest ID. Omit the contract to call methods with unknown results. */
  get: <T extends TMethods<T> = TUntypedApi>(pluginId: string) => T | undefined;
  /** lists installed plugins and their enabled, loaded and API availability states. */
  list: () => Promise<TPluginApiInfo[]>;
  /** reports future API availability changes. Returns an unsubscribe function. */
  onChange: (
    handler: (change: TPluginApiChange) => void | Promise<void>
  ) => () => void;
  /** subscribes to an event from one plugin, including across provider reloads. */
  on: <T = unknown>(
    pluginId: string,
    event: string,
    handler: (payload: T) => void | Promise<void>
  ) => () => void;
  /** sends an event under this plugin's ID and waits for active subscribers. */
  emit: <T>(event: string, payload: T) => Promise<void>;
};
