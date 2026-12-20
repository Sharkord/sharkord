import { assertNotificationsPermission } from '@/helpers/assert-notifications-permission';
import { getFileUrl, getServerUrl } from '@/helpers/get-file-url';
import {
  LocalStorageKey,
  setLocalStorageItem,
  setLocalStorageItemAsJSON,
  setLocalStorageItemBool
} from '@/helpers/storage';
import { i18n } from '@/i18n';
import {
  MicMode,
  type TMessageJumpToTarget,
  type TThreadTarget
} from '@/types';
import type { TServerInfo } from '@sharkord/shared';
import { toast } from 'sonner';
import { markChannelAsRead, setInfo } from '../server/actions';
import { store } from '../store';
import {
  modifierKeysHeldMapSelector,
  mutedChannelIdsSelector,
  pluginSlotDebugSelector,
  voiceChatChannelIdSelector,
  voiceChatSidebarDataSelector
} from './selectors';
import { appSliceActions, type TPluginUiState } from './slice';

export const updatePluginUi = (ui: Partial<TPluginUiState>) =>
  store.dispatch(appSliceActions.updatePluginUi(ui));

export const setAppLoading = (loading: boolean) =>
  store.dispatch(appSliceActions.setAppLoading(loading));

export const setIsAutoConnecting = (isAutoConnecting: boolean) =>
  store.dispatch(appSliceActions.setIsAutoConnecting(isAutoConnecting));

export const setPluginsLoading = (loading: boolean) =>
  store.dispatch(appSliceActions.setLoadingPlugins(loading));

const setOrCreateMeta = (name: string, content: string) => {
  let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);

  if (!el) {
    el = document.createElement('meta');
    el.name = name;
    document.head.appendChild(el);
  }

  el.content = content;
};

const setOrCreateLink = (rel: string, href: string, type = '') => {
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);

  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }

  el.href = href;
  el.type = type;
};

const applyServerBranding = (info: TServerInfo) => {
  document.title = info.name;

  const serverUrl = getServerUrl();
  let logoUrl = `${serverUrl}/favicon.ico`;
  let logoType = 'image/x-icon';
  let touchIconUrl = `${serverUrl}/icon-192.png`;

  if (info.logo) {
    logoUrl = getFileUrl(info.logo);
    logoType = info.logo.mimeType;

    if (info.logo.mimeType !== 'image/svg+xml') {
      touchIconUrl = logoUrl;
    }
  }

  setOrCreateLink('icon', logoUrl, logoType);
  setOrCreateLink('apple-touch-icon', touchIconUrl);
  setOrCreateMeta('apple-mobile-web-app-title', info.name);
};

export const fetchServerInfo = async (): Promise<TServerInfo | undefined> => {
  try {
    const url = getServerUrl();
    const response = await fetch(`${url}/info`);

    if (!response.ok) {
      throw new Error('Failed to fetch server info');
    }

    const data = await response.json();

    return data;
  } catch (error) {
    console.error('Error fetching server info:', error);
  }
};

export const loadApp = async () => {
  const info = await fetchServerInfo();

  if (!info) {
    console.error('Failed to load server info during app load');
    toast.error(i18n.t('common:failedLoadServerInfo'));
    return;
  }

  setInfo(info);
  applyServerBranding(info);
  setAppLoading(false);
};

export const refreshServerBranding = async () => {
  const info = await fetchServerInfo();

  if (!info) return;

  setInfo(info);
  applyServerBranding(info);
};

export const setModViewOpen = (isOpen: boolean, userId?: number) =>
  store.dispatch(
    appSliceActions.setModViewOpen({
      modViewOpen: isOpen,
      userId
    })
  );

export const openThreadSidebar = (parentMessageId: number, channelId: number) =>
  store.dispatch(
    appSliceActions.setThreadSidebarOpen({
      open: true,
      parentMessageId,
      channelId
    })
  );

export const closeThreadSidebar = () =>
  store.dispatch(
    appSliceActions.setThreadSidebarOpen({
      open: false,
      parentMessageId: undefined,
      channelId: undefined
    })
  );

export const resetApp = () => {
  store.dispatch(
    appSliceActions.setModViewOpen({
      modViewOpen: false,
      userId: undefined
    })
  );
  store.dispatch(
    appSliceActions.setThreadSidebarOpen({
      open: false,
      parentMessageId: undefined,
      channelId: undefined
    })
  );
  store.dispatch(appSliceActions.setSelectedThread(undefined));
};

export const setAutoJoinLastChannel = (autoJoin: boolean) => {
  store.dispatch(appSliceActions.setAutoJoinLastChannel(autoJoin));

  setLocalStorageItemBool(LocalStorageKey.AUTO_JOIN_LAST_CHANNEL, autoJoin);
};

export const setVoiceChatFollowsVoice = (follow: boolean) => {
  store.dispatch(appSliceActions.setVoiceChatFollowsVoice(follow));

  setLocalStorageItemBool(LocalStorageKey.VOICE_CHAT_FOLLOWS_VOICE, follow);
};

export const setCloseVoiceChatOnLeave = (close: boolean) => {
  store.dispatch(appSliceActions.setCloseVoiceChatOnLeave(close));

  setLocalStorageItemBool(LocalStorageKey.CLOSE_VOICE_CHAT_ON_LEAVE, close);
};

export const setFreezeAnimatedAvatars = (freeze: boolean) => {
  store.dispatch(appSliceActions.setFreezeAnimatedAvatars(freeze));

  setLocalStorageItemBool(LocalStorageKey.FREEZE_ANIMATED_AVATARS, freeze);
};

export const setAutoLoadYoutubeEmbeds = (autoLoad: boolean) => {
  store.dispatch(appSliceActions.setAutoLoadYoutubeEmbeds(autoLoad));

  setLocalStorageItemBool(LocalStorageKey.AUTO_LOAD_YOUTUBE_EMBEDS, autoLoad);
};

export const setAlwaysShowAllEmbeds = (showAll: boolean) => {
  store.dispatch(appSliceActions.setAlwaysShowAllEmbeds(showAll));

  setLocalStorageItemBool(LocalStorageKey.ALWAYS_SHOW_ALL_EMBEDS, showAll);
};

export const setDisableEmbeds = (disable: boolean) => {
  store.dispatch(appSliceActions.setDisableEmbeds(disable));

  setLocalStorageItemBool(LocalStorageKey.DISABLE_EMBEDS, disable);
};

export const setConvertAsciiEmoji = (convert: boolean) => {
  store.dispatch(appSliceActions.setConvertAsciiEmoji(convert));

  setLocalStorageItemBool(LocalStorageKey.CONVERT_ASCII_EMOJI, convert);
};

export const setStartOnChannelList = (start: boolean) => {
  store.dispatch(appSliceActions.setStartOnChannelList(start));

  setLocalStorageItemBool(LocalStorageKey.START_ON_CHANNEL_LIST, start);
};

export const setPauseNewStreamsByDefault = (pause: boolean) => {
  store.dispatch(appSliceActions.setPauseNewStreamsByDefault(pause));

  setLocalStorageItemBool(LocalStorageKey.PAUSE_NEW_STREAMS_BY_DEFAULT, pause);
};

export const setMuteStreamAudioByDefault = (mute: boolean) => {
  store.dispatch(appSliceActions.setMuteStreamAudioByDefault(mute));

  setLocalStorageItemBool(LocalStorageKey.MUTE_STREAM_AUDIO_BY_DEFAULT, mute);
};

export const setMicMode = (micMode: MicMode) => {
  store.dispatch(appSliceActions.setMicMode(micMode));

  setLocalStorageItem(LocalStorageKey.MIC_MODE, micMode);
};

export const setHotkeysEnabled = (enabled: boolean) => {
  store.dispatch(appSliceActions.setHotkeysEnabled(enabled));

  setLocalStorageItemBool(LocalStorageKey.HOTKEYS_ENABLED, enabled);

  if (!enabled) {
    setMicMode(MicMode.OPEN);
  }
};

export const setSelectedThread = (thread: TThreadTarget | undefined) => {
  store.dispatch(appSliceActions.setSelectedThread(thread));

  if (thread) {
    closeThreadSidebar();
  }
};

export const setSelectedDmChannelId = (channelId: number | undefined) => {
  store.dispatch(appSliceActions.setSelectedDmChannelId(channelId));

  if (channelId !== undefined) {
    markChannelAsRead(channelId);
  }
};

export const setNotifyAllMessages = async (enabled: boolean) => {
  if (enabled) {
    await assertNotificationsPermission();
  }

  store.dispatch(appSliceActions.setNotifyAllMessages(enabled));
  setLocalStorageItemBool(LocalStorageKey.NOTIFY_ALL_MESSAGES, enabled);
};

export const setNotifyMentionsOnly = async (enabled: boolean) => {
  if (enabled) {
    await assertNotificationsPermission();
  }

  store.dispatch(appSliceActions.setNotifyMentionsOnly(enabled));
  setLocalStorageItemBool(LocalStorageKey.NOTIFY_MENTIONS_ONLY, enabled);
};

export const setNotifyDms = async (enabled: boolean) => {
  if (enabled) {
    await assertNotificationsPermission();
  }

  store.dispatch(appSliceActions.setNotifyDms(enabled));
  setLocalStorageItemBool(LocalStorageKey.NOTIFY_DMS, enabled);
};

export const setNotifyReplies = async (enabled: boolean) => {
  if (enabled) {
    await assertNotificationsPermission();
  }

  store.dispatch(appSliceActions.setNotifyReplies(enabled));
  setLocalStorageItemBool(LocalStorageKey.NOTIFY_REPLIES, enabled);
};

export const setNotifyPlugins = async (enabled: boolean) => {
  if (enabled) {
    await assertNotificationsPermission();
  }

  store.dispatch(appSliceActions.setNotifyPlugins(enabled));
  setLocalStorageItemBool(LocalStorageKey.NOTIFY_PLUGINS, enabled);
};

export const setNotificationSounds = (enabled: boolean) => {
  store.dispatch(appSliceActions.setNotificationSounds(enabled));
  setLocalStorageItemBool(LocalStorageKey.NOTIFICATION_SOUNDS, enabled);
};

export const setMessageSentSound = (enabled: boolean) => {
  store.dispatch(appSliceActions.setMessageSentSound(enabled));
  setLocalStorageItemBool(LocalStorageKey.MESSAGE_SENT_SOUND, enabled);
};

export const toggleChannelMuted = (channelId: number) => {
  const mutedChannelIds = mutedChannelIdsSelector(store.getState());
  const nextMutedChannelIds = mutedChannelIds.includes(channelId)
    ? mutedChannelIds.filter((id) => id !== channelId)
    : [...mutedChannelIds, channelId];

  store.dispatch(appSliceActions.setMutedChannelIds(nextMutedChannelIds));
  setLocalStorageItemAsJSON(
    LocalStorageKey.MUTED_CHANNEL_IDS,
    nextMutedChannelIds
  );
};

export const setMessageJumpTarget = (
  payload: TMessageJumpToTarget | undefined
) => store.dispatch(appSliceActions.setMessageJumpTarget(payload));

export const openVoiceChatSidebar = (channelId: number) => {
  store.dispatch(
    appSliceActions.setVoiceChatSidebar({ open: true, channelId })
  );

  markChannelAsRead(channelId);
  setLocalStorageItem(
    LocalStorageKey.VOICE_CHAT_SIDEBAR_CHANNEL_ID,
    channelId.toString()
  );
  setLocalStorageItemBool(LocalStorageKey.VOICE_CHAT_SIDEBAR_STATE, true);
};

export const closeVoiceChatSidebar = () => {
  const state = store.getState();
  const voiceChatChannelId = voiceChatChannelIdSelector(state);

  store.dispatch(
    appSliceActions.setVoiceChatSidebar({
      open: false,
      channelId: voiceChatChannelId
    })
  );

  setLocalStorageItemBool(LocalStorageKey.VOICE_CHAT_SIDEBAR_STATE, false);
};

export const toggleVoiceChatSidebar = (channelId: number) => {
  const state = store.getState();
  const { isOpen, channelId: voiceChatChannelId } =
    voiceChatSidebarDataSelector(state);

  const isSameChannel = voiceChatChannelId === channelId;

  if (isOpen && isSameChannel) {
    closeVoiceChatSidebar();
  } else {
    openVoiceChatSidebar(channelId);
  }
};

export const assertVoiceChatClose = (channelId: number) => {
  const state = store.getState();
  const { isOpen, channelId: voiceChatChannelId } =
    voiceChatSidebarDataSelector(state);

  if (isOpen && voiceChatChannelId === channelId) {
    closeVoiceChatSidebar();
  }
};

export const togglePluginSlotDebug = () => {
  const state = store.getState();
  const current = pluginSlotDebugSelector(state);
  const next = !current;

  store.dispatch(appSliceActions.setPluginSlotDebug(next));
  setLocalStorageItemBool(LocalStorageKey.PLUGIN_SLOT_DEBUG, next);
};

export const setModifierKeysHeldMap = (keysDown: Record<string, boolean>) => {
  const state = store.getState();
  const currentKeysDown = modifierKeysHeldMapSelector(state);
  const hasChanged = Object.keys(keysDown).some(
    (key) => currentKeysDown[key] !== keysDown[key]
  );

  if (!hasChanged) return;

  store.dispatch(appSliceActions.setModifierKeysHeldMap(keysDown));
};
