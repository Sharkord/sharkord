import { MicMode } from '@/types';
import { createSelector } from '@reduxjs/toolkit';
import { createCachedSelector } from 're-reselect';
import type { IRootState } from '../store';

export const pluginUiSelector = (state: IRootState) => state.app.pluginUi;

export const appLoadingSelector = (state: IRootState) => state.app.appLoading;

export const isAutoConnectingSelector = (state: IRootState) =>
  state.app.isAutoConnecting;

export const modViewOpenSelector = (state: IRootState) => state.app.modViewOpen;

export const modViewUserIdSelector = (state: IRootState) =>
  state.app.modViewUserId;

export const loadingPluginsSelector = (state: IRootState) =>
  state.app.loadingPlugins;

export const threadSidebarOpenSelector = (state: IRootState) =>
  state.app.threadSidebarOpen;

export const threadParentMessageIdSelector = (state: IRootState) =>
  state.app.threadParentMessageId;

export const threadChannelIdSelector = (state: IRootState) =>
  state.app.threadChannelId;

export const autoJoinLastChannelSelector = (state: IRootState) =>
  state.app.autoJoinLastChannel;

export const voiceChatFollowsVoiceSelector = (state: IRootState) =>
  state.app.voiceChatFollowsVoice;

export const closeVoiceChatOnLeaveSelector = (state: IRootState) =>
  state.app.closeVoiceChatOnLeave;

export const freezeAnimatedAvatarsSelector = (state: IRootState) =>
  state.app.freezeAnimatedAvatars;

export const autoLoadYoutubeEmbedsSelector = (state: IRootState) =>
  state.app.autoLoadYoutubeEmbeds;

export const alwaysShowAllEmbedsSelector = (state: IRootState) =>
  state.app.alwaysShowAllEmbeds;

export const disableEmbedsSelector = (state: IRootState) =>
  state.app.disableEmbeds;

export const convertAsciiEmojiSelector = (state: IRootState) =>
  state.app.convertAsciiEmoji;

export const startOnChannelListSelector = (state: IRootState) =>
  state.app.startOnChannelList;

export const pauseNewStreamsByDefaultSelector = (state: IRootState) =>
  state.app.pauseNewStreamsByDefault;

export const muteStreamAudioByDefaultSelector = (state: IRootState) =>
  state.app.muteStreamAudioByDefault;

export const hotkeysEnabledSelector = (state: IRootState) =>
  state.app.hotkeysEnabled;

export const pushToTalkSelectedSelector = (state: IRootState) =>
  state.app.hotkeysEnabled && state.app.micMode === MicMode.PUSH_TO_TALK;

export const micModeSelector = (state: IRootState) => state.app.micMode;

export const selectedDmChannelIdSelector = (state: IRootState) =>
  state.app.selectedDmChannelId;

export const selectedThreadSelector = (state: IRootState) =>
  state.app.selectedThread;

export const notifyAllMessagesSelector = (state: IRootState) =>
  state.app.notifyAllMessages;

export const notifyMentionsOnlySelector = (state: IRootState) =>
  state.app.notifyMentionsOnly;

export const notifyDmsSelector = (state: IRootState) => state.app.notifyDms;

export const notifyRepliesSelector = (state: IRootState) =>
  state.app.notifyReplies;

export const notifyPluginsSelector = (state: IRootState) =>
  state.app.notifyPlugins;

export const messageJumpTargetSelector = (state: IRootState) =>
  state.app.messageJumpTarget;

export const voiceChatSidebarOpenSelector = (state: IRootState) =>
  state.app.voiceChatSidebarOpen;

export const voiceChatChannelIdSelector = (state: IRootState) =>
  state.app.voiceChatChannelId;

export const pluginSlotDebugSelector = (state: IRootState) =>
  state.app.pluginSlotDebug;

export const voiceChatSidebarDataSelector = createSelector(
  [voiceChatSidebarOpenSelector, voiceChatChannelIdSelector],
  (isOpen, channelId) => ({ isOpen, channelId })
);

export const threadSidebarDataSelector = createSelector(
  [
    threadSidebarOpenSelector,
    threadParentMessageIdSelector,
    threadChannelIdSelector
  ],
  (isOpen, parentMessageId, channelId) => ({
    isOpen,
    parentMessageId,
    channelId,
    activeThreadMessageId: isOpen ? parentMessageId : undefined
  })
);

export const modifierKeysHeldMapSelector = (state: IRootState) =>
  state.app.modifierKeysHeldMap;

export const isShiftHeldSelector = (state: IRootState) =>
  state.app.modifierKeysHeldMap?.Shift ?? false;

export const notificationSoundsSelector = (state: IRootState) =>
  state.app.notificationSounds;

export const messageSentSoundSelector = (state: IRootState) =>
  state.app.messageSentSound;

export const mutedChannelIdsSelector = (state: IRootState) =>
  state.app.mutedChannelIds;

export const isChannelMutedSelector = createCachedSelector(
  [mutedChannelIdsSelector, (_: IRootState, channelId: number) => channelId],
  (mutedChannelIds, channelId) => mutedChannelIds.includes(channelId)
)((_, channelId) => channelId);
