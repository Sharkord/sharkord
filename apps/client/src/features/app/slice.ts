import { isDesktopApp } from '@/helpers/is-desktop-app';
import {
  getLocalStorageItem,
  getLocalStorageItemAsJSON,
  getLocalStorageItemAsNumber,
  getLocalStorageItemBool,
  LocalStorageKey
} from '@/helpers/storage';
import {
  MicMode,
  type TDevices,
  type TMessageJumpToTarget,
  type TThreadTarget
} from '@/types';
import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { TPluginStoreState } from '@sharkord/shared';

export type TPluginUiState = Pick<
  TPluginStoreState,
  'theme' | 'language' | 'isMobile' | 'leftSidebarOpen' | 'rightSidebarOpen'
>;

export interface TAppState {
  pluginUi: TPluginUiState;
  appLoading: boolean;
  isAutoConnecting: boolean;
  loadingPlugins: boolean;
  devices: TDevices | undefined;
  modViewOpen: boolean;
  modViewUserId: number | undefined;
  threadSidebarOpen: boolean;
  threadParentMessageId: number | undefined;
  threadChannelId: number | undefined;
  autoJoinLastChannel: boolean;
  voiceChatFollowsVoice: boolean;
  closeVoiceChatOnLeave: boolean;
  freezeAnimatedAvatars: boolean;
  autoLoadYoutubeEmbeds: boolean;
  alwaysShowAllEmbeds: boolean;
  disableEmbeds: boolean;
  convertAsciiEmoji: boolean;
  startOnChannelList: boolean;
  pauseNewStreamsByDefault: boolean;
  muteStreamAudioByDefault: boolean;
  micMode: MicMode;
  hotkeysEnabled: boolean;
  selectedDmChannelId: number | undefined;
  selectedThread: TThreadTarget | undefined;
  notifyAllMessages: boolean;
  notifyMentionsOnly: boolean;
  notifyDms: boolean;
  notifyReplies: boolean;
  notifyPlugins: boolean;
  notificationSounds: boolean;
  messageSentSound: boolean;
  mutedChannelIds: number[];
  messageJumpTarget: TMessageJumpToTarget | undefined;
  voiceChatSidebarOpen: boolean;
  voiceChatChannelId: number | undefined;
  pluginSlotDebug: boolean;
  modifierKeysHeldMap: Record<string, boolean>;
}

const initialState: TAppState = {
  pluginUi: {
    theme: 'dark',
    language: 'en',
    isMobile: false,
    leftSidebarOpen: false,
    rightSidebarOpen: false
  },
  appLoading: true,
  isAutoConnecting: false,
  loadingPlugins: true,
  devices: undefined,
  modViewOpen: false,
  modViewUserId: undefined,
  threadSidebarOpen: false,
  threadParentMessageId: undefined,
  threadChannelId: undefined,
  autoJoinLastChannel: getLocalStorageItemBool(
    LocalStorageKey.AUTO_JOIN_LAST_CHANNEL,
    false
  ),
  voiceChatFollowsVoice: getLocalStorageItemBool(
    LocalStorageKey.VOICE_CHAT_FOLLOWS_VOICE,
    false
  ),
  closeVoiceChatOnLeave: getLocalStorageItemBool(
    LocalStorageKey.CLOSE_VOICE_CHAT_ON_LEAVE,
    false
  ),
  freezeAnimatedAvatars: getLocalStorageItemBool(
    LocalStorageKey.FREEZE_ANIMATED_AVATARS,
    false
  ),
  autoLoadYoutubeEmbeds: getLocalStorageItemBool(
    LocalStorageKey.AUTO_LOAD_YOUTUBE_EMBEDS,
    false
  ),
  alwaysShowAllEmbeds: getLocalStorageItemBool(
    LocalStorageKey.ALWAYS_SHOW_ALL_EMBEDS,
    false
  ),
  disableEmbeds: getLocalStorageItemBool(LocalStorageKey.DISABLE_EMBEDS, false),
  convertAsciiEmoji: getLocalStorageItemBool(
    LocalStorageKey.CONVERT_ASCII_EMOJI,
    true
  ),
  startOnChannelList: getLocalStorageItemBool(
    LocalStorageKey.START_ON_CHANNEL_LIST,
    false
  ),
  pauseNewStreamsByDefault: getLocalStorageItemBool(
    LocalStorageKey.PAUSE_NEW_STREAMS_BY_DEFAULT,
    false
  ),
  muteStreamAudioByDefault: getLocalStorageItemBool(
    LocalStorageKey.MUTE_STREAM_AUDIO_BY_DEFAULT,
    false
  ),
  micMode:
    getLocalStorageItem(LocalStorageKey.MIC_MODE) === MicMode.PUSH_TO_TALK
      ? MicMode.PUSH_TO_TALK
      : MicMode.OPEN,
  hotkeysEnabled:
    isDesktopApp() ||
    getLocalStorageItemBool(LocalStorageKey.HOTKEYS_ENABLED, false),
  selectedDmChannelId: undefined,
  selectedThread: undefined,
  notifyAllMessages: getLocalStorageItemBool(
    LocalStorageKey.NOTIFY_ALL_MESSAGES,
    isDesktopApp()
  ),
  notifyMentionsOnly: getLocalStorageItemBool(
    LocalStorageKey.NOTIFY_MENTIONS_ONLY,
    false
  ),
  notifyDms: getLocalStorageItemBool(
    LocalStorageKey.NOTIFY_DMS,
    isDesktopApp()
  ),
  notifyReplies: getLocalStorageItemBool(
    LocalStorageKey.NOTIFY_REPLIES,
    isDesktopApp()
  ),
  notifyPlugins: getLocalStorageItemBool(
    LocalStorageKey.NOTIFY_PLUGINS,
    isDesktopApp()
  ),
  notificationSounds: getLocalStorageItemBool(
    LocalStorageKey.NOTIFICATION_SOUNDS,
    true
  ),
  messageSentSound: getLocalStorageItemBool(
    LocalStorageKey.MESSAGE_SENT_SOUND,
    true
  ),
  mutedChannelIds:
    getLocalStorageItemAsJSON<number[]>(LocalStorageKey.MUTED_CHANNEL_IDS) ??
    [],
  messageJumpTarget: undefined,
  voiceChatSidebarOpen: getLocalStorageItemBool(
    LocalStorageKey.VOICE_CHAT_SIDEBAR_STATE,
    false
  ),
  voiceChatChannelId: getLocalStorageItemAsNumber(
    LocalStorageKey.VOICE_CHAT_SIDEBAR_CHANNEL_ID
  ),
  pluginSlotDebug: getLocalStorageItemBool(
    LocalStorageKey.PLUGIN_SLOT_DEBUG,
    false
  ),
  modifierKeysHeldMap: { Shift: false, Control: false, Alt: false }
};

export const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    updatePluginUi: (state, action: PayloadAction<Partial<TPluginUiState>>) => {
      state.pluginUi = {
        ...state.pluginUi,
        ...action.payload
      };
    },
    setAppLoading: (state, action: PayloadAction<boolean>) => {
      state.appLoading = action.payload;
    },
    setDevices: (state, action: PayloadAction<TDevices>) => {
      state.devices = action.payload;
    },
    setLoadingPlugins: (state, action: PayloadAction<boolean>) => {
      state.loadingPlugins = action.payload;
    },
    setModViewOpen: (
      state,
      action: PayloadAction<{
        modViewOpen: boolean;
        userId?: number;
      }>
    ) => {
      state.modViewOpen = action.payload.modViewOpen;
      state.modViewUserId = action.payload.userId;
    },
    setThreadSidebarOpen: (
      state,
      action: PayloadAction<{
        open: boolean;
        parentMessageId?: number;
        channelId?: number;
      }>
    ) => {
      state.threadSidebarOpen = action.payload.open;
      state.threadParentMessageId = action.payload.parentMessageId;
      state.threadChannelId = action.payload.channelId;
    },
    setAutoJoinLastChannel: (state, action: PayloadAction<boolean>) => {
      state.autoJoinLastChannel = action.payload;
    },
    setVoiceChatFollowsVoice: (state, action: PayloadAction<boolean>) => {
      state.voiceChatFollowsVoice = action.payload;
    },
    setCloseVoiceChatOnLeave: (state, action: PayloadAction<boolean>) => {
      state.closeVoiceChatOnLeave = action.payload;
    },
    setFreezeAnimatedAvatars: (state, action: PayloadAction<boolean>) => {
      state.freezeAnimatedAvatars = action.payload;
    },
    setAutoLoadYoutubeEmbeds: (state, action: PayloadAction<boolean>) => {
      state.autoLoadYoutubeEmbeds = action.payload;
    },
    setAlwaysShowAllEmbeds: (state, action: PayloadAction<boolean>) => {
      state.alwaysShowAllEmbeds = action.payload;
    },
    setDisableEmbeds: (state, action: PayloadAction<boolean>) => {
      state.disableEmbeds = action.payload;
    },
    setConvertAsciiEmoji: (state, action: PayloadAction<boolean>) => {
      state.convertAsciiEmoji = action.payload;
    },
    setStartOnChannelList: (state, action: PayloadAction<boolean>) => {
      state.startOnChannelList = action.payload;
    },
    setPauseNewStreamsByDefault: (state, action: PayloadAction<boolean>) => {
      state.pauseNewStreamsByDefault = action.payload;
    },
    setMuteStreamAudioByDefault: (state, action: PayloadAction<boolean>) => {
      state.muteStreamAudioByDefault = action.payload;
    },
    setMicMode: (state, action: PayloadAction<MicMode>) => {
      state.micMode = action.payload;
    },
    setHotkeysEnabled: (state, action: PayloadAction<boolean>) => {
      state.hotkeysEnabled = action.payload;
    },
    setIsAutoConnecting: (state, action: PayloadAction<boolean>) => {
      state.isAutoConnecting = action.payload;
    },
    setSelectedDmChannelId: (
      state,
      action: PayloadAction<number | undefined>
    ) => {
      state.selectedDmChannelId = action.payload;
    },
    setSelectedThread: (
      state,
      action: PayloadAction<TThreadTarget | undefined>
    ) => {
      state.selectedThread = action.payload;
    },
    setNotifyAllMessages: (state, action: PayloadAction<boolean>) => {
      state.notifyAllMessages = action.payload;
    },
    setNotifyMentionsOnly: (state, action: PayloadAction<boolean>) => {
      state.notifyMentionsOnly = action.payload;
    },
    setNotifyDms: (state, action: PayloadAction<boolean>) => {
      state.notifyDms = action.payload;
    },
    setNotifyReplies: (state, action: PayloadAction<boolean>) => {
      state.notifyReplies = action.payload;
    },
    setNotifyPlugins: (state, action: PayloadAction<boolean>) => {
      state.notifyPlugins = action.payload;
    },
    setNotificationSounds: (state, action: PayloadAction<boolean>) => {
      state.notificationSounds = action.payload;
    },
    setMessageSentSound: (state, action: PayloadAction<boolean>) => {
      state.messageSentSound = action.payload;
    },
    setMutedChannelIds: (state, action: PayloadAction<number[]>) => {
      state.mutedChannelIds = action.payload;
    },
    setMessageJumpTarget: (
      state,
      action: PayloadAction<TMessageJumpToTarget | undefined>
    ) => {
      state.messageJumpTarget = action.payload;
    },
    setVoiceChatSidebar: (
      state,
      action: PayloadAction<{
        open: boolean;
        channelId?: number;
      }>
    ) => {
      state.voiceChatSidebarOpen = action.payload.open;
      state.voiceChatChannelId = action.payload.channelId;
    },
    setPluginSlotDebug: (state, action: PayloadAction<boolean>) => {
      state.pluginSlotDebug = action.payload;
    },
    setModifierKeysHeldMap: (
      state,
      action: PayloadAction<Record<string, boolean>>
    ) => {
      state.modifierKeysHeldMap = action.payload;
    }
  }
});

const appSliceActions = appSlice.actions;
const appSliceReducer = appSlice.reducer;

export { appSliceActions, appSliceReducer };
