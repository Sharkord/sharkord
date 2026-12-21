import { Dialog } from '@/components/dialogs/dialogs';
import { logDebug } from '@/helpers/browser-logger';
import { getServerHost } from '@/helpers/get-file-url';
import { playSound } from '@/helpers/sounds';
import { pushVoiceDebugEvent } from '@/helpers/voice-debug';
import { i18n } from '@/i18n';
import { cleanup, connectToTRPC, getTRPCClient } from '@/lib/trpc';
import type { TMessageJumpToTarget } from '@/types';
import {
  type TLocale,
  type TPublicServerSettings,
  type TServerInfo
} from '@sharkord/shared';
import { TRPCClientError } from '@trpc/client';
import { throttle } from 'lodash-es';
import { toast } from 'sonner';
import {
  selectedDmChannelIdSelector,
  voiceChatSidebarDataSelector
} from '../app/selectors';
import { appSliceActions } from '../app/slice';
import { openDialog } from '../dialogs/actions';
import { store } from '../store';
import {
  channelReadStateByIdSelector,
  currentVoiceChannelIdSelector,
  isChannelTextVisibleByIdSelector,
  selectedChannelIdSelector
} from './channels/selectors';
import { startFileTokenRefresh, stopFileTokenRefresh } from './files/actions';
import {
  processPluginComponents,
  setPluginCapabilityAccess,
  setPluginCommands
} from './plugins/actions';
import { dispatchClientEvent } from './plugins/client-events';
import { dismissUnloadedPluginToasts } from './plugins/plugin-toast';
import { connectedSelector, infoSelector } from './selectors';
import { serverSliceActions } from './slice';
import {
  SoundType,
  type TActivePluginPage,
  type TDisconnectInfo
} from './types';

let unsubscribeFromServer: (() => void) | null = null;

export const setConnected = (status: boolean) => {
  store.dispatch(serverSliceActions.setConnected(status));
};

export const resetServerState = () => {
  dismissUnloadedPluginToasts([]);
  store.dispatch(serverSliceActions.resetState());
};

export const setDisconnectInfo = (info: TDisconnectInfo | undefined) => {
  store.dispatch(serverSliceActions.setDisconnectInfo(info));
};

export const setDmsOpen = (open: boolean) => {
  store.dispatch(serverSliceActions.setDmsOpen(open));
};

export const setPublicServerSettings = (
  settings: TPublicServerSettings | undefined
) => {
  store.dispatch(serverSliceActions.setPublicSettings(settings));
};

export const setInfo = (info: TServerInfo | undefined) => {
  store.dispatch(serverSliceActions.setInfo(info));
};

export const setActivePluginPage = (page: TActivePluginPage | undefined) => {
  store.dispatch(serverSliceActions.setActivePluginPage(page));
};

export const connect = async () => {
  const state = store.getState();
  const info = infoSelector(state);

  if (!info) {
    throw new Error('Failed to fetch server info');
  }

  const { serverId } = info;

  const host = getServerHost();
  const trpc = await connectToTRPC(host);

  const { hasPassword, handshakeHash, serverVersion } =
    await trpc.others.handshake.query();

  if (!import.meta.env.DEV && serverVersion !== VITE_APP_VERSION) {
    openDialog(Dialog.SERVER_UPDATED);
    return;
  }

  if (hasPassword) {
    // show password prompt
    openDialog(Dialog.SERVER_PASSWORD, { handshakeHash, serverId });
    return;
  }

  const { showWelcomeDialog } = await joinServer(handshakeHash);

  if (showWelcomeDialog) {
    openDialog(Dialog.WELCOME_PROFILE_SETUP);
  }
};

export const joinServer = async (handshakeHash: string, password?: string) => {
  const trpc = getTRPCClient();
  const data = await trpc.others.joinServer.query({
    handshakeHash,
    password,
    locale: i18n.resolvedLanguage as TLocale,
    clientVersion: VITE_APP_VERSION
  });

  logDebug('joinServer', data);

  const { initSubscriptions } = await import('./subscriptions');

  try {
    unsubscribeFromServer?.();
  } catch (error) {
    logDebug('failed to unsubscribe stale subscriptions', error);
  }

  unsubscribeFromServer = initSubscriptions();

  store.dispatch(serverSliceActions.setInitialData(data));

  startFileTokenRefresh();
  setPluginCommands(data.commands);
  setPluginCapabilityAccess(data.pluginCapabilityAccess);

  await processPluginComponents(data.pluginIdsWithComponents);

  return {
    showWelcomeDialog: data.showWelcomeDialog
  };
};

export const disconnectFromServer = () => {
  stopFileTokenRefresh();
  cleanup();
  unsubscribeFromServer?.();
};

const RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 8_000];

let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectDisconnectInfo: TDisconnectInfo | undefined;

export const cancelReconnect = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  reconnectAttempt = 0;
  reconnectDisconnectInfo = undefined;
};

const abandonReconnect = () => {
  const info = reconnectDisconnectInfo;

  cleanup();
  setDisconnectInfo(info);
  playSound(SoundType.SERVER_DISCONNECTED);
};

// a reconnected socket starts unauthenticated: the server only sets ctx.authenticated and
// tracks the user in joinServer, and every subscription sits behind that. so recovering a
// dropped connection means replaying the whole join, not just reopening the transport.
export const reconnectToServer = (info: TDisconnectInfo) => {
  if (reconnectTimer) return;

  const state = store.getState();

  if (reconnectAttempt === 0 && !connectedSelector(state)) {
    setConnected(false);
    cleanup();

    return;
  }

  setConnected(false);

  reconnectDisconnectInfo = info;

  const delay = RECONNECT_DELAYS_MS[reconnectAttempt];

  if (delay === undefined) {
    abandonReconnect();
    return;
  }

  if (reconnectAttempt === 0) {
    playSound(SoundType.SERVER_RECONNECTING);
    dispatchClientEvent('connection:lost', {});
  }

  reconnectAttempt += 1;

  pushVoiceDebugEvent('ws', 'reconnect scheduled', {
    attempt: reconnectAttempt,
    delay,
    code: info.code,
    reason: info.reason
  });

  store.dispatch(
    serverSliceActions.setReconnect({
      attempt: reconnectAttempt,
      maxAttempts: RECONNECT_DELAYS_MS.length,
      nextAttemptAt: Date.now() + delay
    })
  );

  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;

    store.dispatch(
      serverSliceActions.setReconnect({
        attempt: reconnectAttempt,
        maxAttempts: RECONNECT_DELAYS_MS.length,
        nextAttemptAt: null
      })
    );

    try {
      // connect() opens the password dialog instead of joining when the server asks for one,
      // so reconnecting stays true until setInitialData clears it
      await connect();

      cancelReconnect();
      playSound(SoundType.SERVER_RECONNECTED);
      dispatchClientEvent('connection:restored', {});

      pushVoiceDebugEvent('ws', 'reconnected', {
        voiceChannelId: currentVoiceChannelIdSelector(store.getState())
      });
    } catch (error) {
      logDebug('reconnect attempt failed', error);

      pushVoiceDebugEvent('error', 'reconnect attempt failed', {
        error: String(error)
      });

      const isAuthFailure =
        error instanceof TRPCClientError &&
        (error.data?.code === 'UNAUTHORIZED' ||
          error.data?.code === 'FORBIDDEN');

      if (isAuthFailure) {
        abandonReconnect();
        return;
      }

      reconnectToServer(info);
    }
  }, delay);
};

export const jumpToMessage = (target: TMessageJumpToTarget) => {
  store.dispatch(appSliceActions.setMessageJumpTarget(target));

  if (target.isDm) {
    setDmsOpen(true);
    store.dispatch(appSliceActions.setSelectedDmChannelId(target.channelId));

    return;
  }

  setDmsOpen(false);
  store.dispatch(appSliceActions.setSelectedDmChannelId(undefined));
  store.dispatch(serverSliceActions.setSelectedChannelId(target.channelId));

  const state = store.getState();

  if (isChannelTextVisibleByIdSelector(state, target.channelId)) {
    markChannelAsRead(target.channelId);
  }
};

export const markChannelAsRead = async (
  channelId: number,
  force: boolean = false
) => {
  const state = store.getState();
  const unreadCount = channelReadStateByIdSelector(state, channelId);

  if (!force && unreadCount === 0) {
    return;
  }

  if (unreadCount > 0) {
    store.dispatch(
      serverSliceActions.setChannelReadState({ channelId, count: 0 })
    );
  }

  try {
    const trpc = getTRPCClient();

    await trpc.channels.markAsRead.mutate({ channelId });
  } catch {
    if (unreadCount > 0) {
      store.dispatch(
        serverSliceActions.setChannelReadState({
          channelId,
          count: unreadCount
        })
      );
    }
  }
};

export const markOnScreenChannelsAsRead = () => {
  const state = store.getState();
  const selectedChannelId = selectedChannelIdSelector(state);
  const selectedDmChannelId = selectedDmChannelIdSelector(state);
  const { channelId: voiceChatChannelId } = voiceChatSidebarDataSelector(state);

  [selectedChannelId, selectedDmChannelId, voiceChatChannelId].forEach(
    (channelId) => {
      if (!channelId) return;

      if (isChannelTextVisibleByIdSelector(state, channelId)) {
        markChannelAsRead(channelId);
      }
    }
  );
};

const MARK_AS_READ_THROTTLE_MS = 2_000;
const markAsReadThrottles = new Map<number, () => void>();

export const markVisibleChannelAsRead = (channelId: number) => {
  let markAsRead = markAsReadThrottles.get(channelId);

  if (!markAsRead) {
    markAsRead = throttle(() => {
      markChannelAsRead(channelId, true);
    }, MARK_AS_READ_THROTTLE_MS);

    markAsReadThrottles.set(channelId, markAsRead);
  }

  markAsRead();
};

window.useToken = async (token: string) => {
  const trpc = getTRPCClient();

  try {
    const { showServerWizard } = await trpc.others.useSecretToken.mutate({
      token
    });

    toast.success(i18n.t('common:nowServerOwner'));

    if (showServerWizard) {
      openDialog(Dialog.SERVER_WIZARD);
    }
  } catch {
    toast.error(i18n.t('common:invalidAccessToken'));
  }
};

window.sharkordDebug = {
  ...window.sharkordDebug,
  openSoundsModal: () => openDialog(Dialog.SOUNDS)
};
