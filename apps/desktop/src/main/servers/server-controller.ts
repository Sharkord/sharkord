import { isMismatchStatus } from '../../shared/is-mismatch-status';
import type {
  TAddServerError,
  TDesktopSettings,
  TServer,
  TServersState,
  TSettingsTab
} from '../../shared/types';
import type { TServerViews } from '../views/server-views';
import { fetchServer, type TFetch } from './fetch-server';
import { normalizeServerUrl } from './normalize-server-url';
import { readStore, writeStore } from './server-store';

const isSameServer = (first: TServer, second: TServer) =>
  first.name === second.name &&
  first.url === second.url &&
  first.iconUrl === second.iconUrl;

const createServerController = (
  filePath: string,
  views: TServerViews,
  onChange: (state: TServersState) => void,
  fetchUrl: TFetch
) => {
  const stored = readStore(filePath);

  let servers = stored.servers;
  let railHidden = stored.railHidden;
  let selectedId: string | null = null;
  let settings = stored.settings;
  let mediaAllowedIds = stored.mediaAllowedIds;
  let allowedLinkSchemes = stored.allowedLinkSchemes;
  let adding = false;
  let pendingAddress: string | null = null;
  let settingsOpen = false;
  let settingsTab: TSettingsTab = 'general';
  let overlay = false;
  let sourcePickerOpen = false;

  views.setBackgroundThrottled(settings.throttleHiddenServers);
  views.setSpellcheckEnabled(settings.spellcheck);

  const save = () => {
    writeStore(filePath, {
      servers,
      railHidden,
      selectedId,
      settings,
      mediaAllowedIds,
      allowedLinkSchemes
    });
  };

  const restored = servers.find(({ id }) => id === stored.selectedId);
  const [first] = servers;

  if (restored) {
    selectedId = restored.id;
  } else if (first) {
    selectedId = first.id;
  }

  const isSelectedMismatched = () =>
    selectedId !== null && isMismatchStatus(views.getStatus(selectedId));

  const getState = (): TServersState => ({
    servers,
    selectedId,
    adding,
    pendingAddress,
    settingsOpen,
    settingsTab,
    settings,
    railVisible: servers.length > 0 && (!railHidden || isSelectedMismatched()),
    railLocked: isSelectedMismatched(),
    unread: views.getUnread(),
    statuses: Object.fromEntries(
      servers.map(({ id }) => [id, views.getStatus(id)])
    ),
    allowedLinkSchemes
  });

  const isSelectedUnloaded = () => {
    if (selectedId === null) {
      return false;
    }

    const status = views.getStatus(selectedId);

    return status === 'loading' || status === 'error';
  };

  const applyLayout = (state: TServersState) => {
    views.setLayout({
      railVisible: state.railVisible,
      fullShell:
        state.adding ||
        state.settingsOpen ||
        state.servers.length === 0 ||
        overlay ||
        sourcePickerOpen ||
        isSelectedUnloaded()
    });
  };

  const sync = () => {
    const state = getState();
    const selected = servers.find((candidate) => candidate.id === selectedId);

    applyLayout(state);

    if (selected && !adding && !settingsOpen) {
      views.show(selected);
    } else {
      views.hideAll();
    }

    onChange(state);
  };

  const notify = () => {
    const state = getState();

    applyLayout(state);
    onChange(state);
  };

  const refresh = async (serverId?: string) => {
    const targets = serverId
      ? servers.filter(({ id }) => id === serverId)
      : servers;

    const fetched = await Promise.all(
      targets.map((server) => fetchServer(server.url, fetchUrl))
    );

    const latestByUrl = new Map<string, TServer>();

    for (const latest of fetched) {
      if (latest) {
        latestByUrl.set(latest.url, latest);
      }
    }

    let changed = false;

    servers = servers.map((server) => {
      const latest = latestByUrl.get(server.url);

      if (!latest || latest.id !== server.id || isSameServer(latest, server)) {
        return server;
      }

      changed = true;

      return { ...server, name: latest.name, iconUrl: latest.iconUrl };
    });

    if (!changed) {
      return;
    }

    save();
    sync();
  };

  // one server at a time, starting with the selected one, so startup is not a burst of page loads
  const loadAll = async () => {
    const selected = servers.find(({ id }) => id === selectedId);

    if (selected) {
      await views.load(selected);
    }

    let next = servers.find(({ id }) => !views.has(id));

    while (next) {
      await views.load(next);

      next = servers.find(({ id }) => !views.has(id));
    }
  };

  const select = (id: string) => {
    const exists = servers.some((candidate) => candidate.id === id);

    if (!exists) {
      return;
    }

    selectedId = id;
    adding = false;
    pendingAddress = null;
    settingsOpen = false;

    save();
    sync();
  };

  const retry = (id: string) => {
    const server = servers.find((candidate) => candidate.id === id);

    if (!server) {
      return;
    }

    views.reload(server);
  };

  const setAdding = (value: boolean) => {
    adding = value;
    pendingAddress = null;

    if (value) {
      settingsOpen = false;
    }

    sync();
  };

  const openAddServer = (input: string) => {
    const origin = normalizeServerUrl(input);
    const existing = servers.find(({ url }) => url === origin);

    if (existing) {
      select(existing.id);

      return;
    }

    adding = true;
    pendingAddress = input;
    settingsOpen = false;

    sync();
  };

  const setSettingsOpen = (value: boolean, tab: TSettingsTab = 'general') => {
    settingsOpen = value;
    settingsTab = tab;

    if (value) {
      adding = false;
    }

    sync();
  };

  const updateSettings = (patch: Partial<TDesktopSettings>) => {
    settings = { ...settings, ...patch };

    views.setBackgroundThrottled(settings.throttleHiddenServers);
    views.setSpellcheckEnabled(settings.spellcheck);
    save();
    notify();
  };

  const setOverlay = (value: boolean) => {
    overlay = value;

    applyLayout(getState());
  };

  const setSourcePickerOpen = (value: boolean) => {
    sourcePickerOpen = value;

    applyLayout(getState());
  };

  const setRailHidden = (value: boolean) => {
    railHidden = value;

    save();
    sync();
  };

  const toggleRail = () => {
    setRailHidden(!railHidden);
  };

  const add = async (input: string): Promise<TAddServerError | null> => {
    const origin = normalizeServerUrl(input);

    if (!origin) {
      return 'invalid-url';
    }

    const server = await fetchServer(origin, fetchUrl);

    if (!server) {
      return 'unreachable';
    }

    if (servers.some((candidate) => candidate.id === server.id)) {
      return 'duplicate';
    }

    // the first server of a fresh start should be seen with its list, later ones
    // respect whatever the user chose
    if (servers.length === 0) {
      railHidden = false;
    }

    servers = [...servers, server];
    selectedId = server.id;
    adding = false;
    pendingAddress = null;

    save();

    sync();

    return null;
  };

  const isMediaAllowed = (id: string) => mediaAllowedIds.includes(id);

  const allowMedia = (id: string) => {
    if (isMediaAllowed(id) || !servers.some((server) => server.id === id)) {
      return;
    }

    mediaAllowedIds = [...mediaAllowedIds, id];

    save();
  };

  const isLinkSchemeAllowed = (id: string, protocol: string) =>
    allowedLinkSchemes.some(
      (allowed) => allowed.serverId === id && allowed.protocol === protocol
    );

  const allowLinkScheme = (id: string, protocol: string) => {
    if (
      isLinkSchemeAllowed(id, protocol) ||
      !servers.some((server) => server.id === id)
    ) {
      return;
    }

    allowedLinkSchemes = [...allowedLinkSchemes, { serverId: id, protocol }];

    save();
    notify();
  };

  const revokeLinkScheme = (id: string, protocol: string) => {
    if (!isLinkSchemeAllowed(id, protocol)) {
      return;
    }

    allowedLinkSchemes = allowedLinkSchemes.filter(
      (allowed) => allowed.serverId !== id || allowed.protocol !== protocol
    );

    save();
    notify();
  };

  const remove = (id: string) => {
    servers = servers.filter((candidate) => candidate.id !== id);
    mediaAllowedIds = mediaAllowedIds.filter((allowedId) => allowedId !== id);
    allowedLinkSchemes = allowedLinkSchemes.filter(
      ({ serverId }) => serverId !== id
    );

    views.remove(id);

    if (selectedId === id) {
      const [next] = servers;

      selectedId = next ? next.id : null;
    }

    save();

    sync();
  };

  refresh();

  return {
    getState,
    sync,
    notify,
    loadAll,
    refresh,
    select,
    retry,
    setAdding,
    openAddServer,
    setSettingsOpen,
    updateSettings,
    setOverlay,
    setSourcePickerOpen,
    setRailHidden,
    toggleRail,
    add,
    remove,
    isMediaAllowed,
    allowMedia,
    isLinkSchemeAllowed,
    allowLinkScheme,
    revokeLinkScheme
  };
};

type TServerController = ReturnType<typeof createServerController>;

export { createServerController };
export type { TServerController };
