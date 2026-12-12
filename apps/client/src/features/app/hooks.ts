import type { IRootState } from '@/features/store';
import { useHotkeyState } from '@/hooks/use-hotkeys';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  alwaysShowAllEmbedsSelector,
  appLoadingSelector,
  autoJoinLastChannelSelector,
  autoLoadYoutubeEmbedsSelector,
  closeVoiceChatOnLeaveSelector,
  convertAsciiEmojiSelector,
  disableEmbedsSelector,
  freezeAnimatedAvatarsSelector,
  hotkeysEnabledSelector,
  isAutoConnectingSelector,
  isChannelMutedSelector,
  isShiftHeldSelector,
  loadingPluginsSelector,
  messageJumpTargetSelector,
  messageSentSoundSelector,
  micModeSelector,
  modViewOpenSelector,
  modViewUserIdSelector,
  muteStreamAudioByDefaultSelector,
  notificationSoundsSelector,
  notifyAllMessagesSelector,
  notifyDmsSelector,
  notifyMentionsOnlySelector,
  notifyPluginsSelector,
  notifyRepliesSelector,
  pauseNewStreamsByDefaultSelector,
  pluginSlotDebugSelector,
  pushToTalkSelectedSelector,
  selectedDmChannelIdSelector,
  selectedThreadSelector,
  startOnChannelListSelector,
  threadSidebarDataSelector,
  voiceChatFollowsVoiceSelector,
  voiceChatSidebarDataSelector
} from './selectors';

export const useIsAppLoading = () => useSelector(appLoadingSelector);

export const useIsAutoConnecting = () => useSelector(isAutoConnectingSelector);

export const useIsPluginsLoading = () => useSelector(loadingPluginsSelector);

export const useModViewOpen = () => {
  const isOpen = useSelector(modViewOpenSelector);
  const userId = useSelector(modViewUserIdSelector);

  return useMemo(() => ({ isOpen, userId }), [isOpen, userId]);
};

export const useThreadSidebar = () => useSelector(threadSidebarDataSelector);

export const useAutoJoinLastChannel = () =>
  useSelector(autoJoinLastChannelSelector);

export const useVoiceChatFollowsVoice = () =>
  useSelector(voiceChatFollowsVoiceSelector);

export const useCloseVoiceChatOnLeave = () =>
  useSelector(closeVoiceChatOnLeaveSelector);

export const useFreezeAnimatedAvatars = () =>
  useSelector(freezeAnimatedAvatarsSelector);

export const useAutoLoadYoutubeEmbeds = () =>
  useSelector(autoLoadYoutubeEmbedsSelector);

export const useAlwaysShowAllEmbeds = () =>
  useSelector(alwaysShowAllEmbedsSelector);

export const useDisableEmbeds = () => useSelector(disableEmbedsSelector);

export const useConvertAsciiEmoji = () =>
  useSelector(convertAsciiEmojiSelector);

export const useStartOnChannelList = () =>
  useSelector(startOnChannelListSelector);

export const usePauseNewStreamsByDefault = () =>
  useSelector(pauseNewStreamsByDefaultSelector);

export const useMuteStreamAudioByDefault = () =>
  useSelector(muteStreamAudioByDefaultSelector);

export const useHotkeysEnabled = () => useSelector(hotkeysEnabledSelector);

export const usePushToTalkActive = () => {
  const pushToTalkSelected = useSelector(pushToTalkSelectedSelector);
  const { status, capabilities } = useHotkeyState();

  return pushToTalkSelected && status === 'connected' && capabilities.keyUp;
};

export const useMicMode = () => useSelector(micModeSelector);

export const useSelectedDmChannelId = () =>
  useSelector(selectedDmChannelIdSelector);

export const useSelectedThread = () => useSelector(selectedThreadSelector);

export const useNotifyAllMessages = () =>
  useSelector(notifyAllMessagesSelector);

export const useNotifyMentionsOnly = () =>
  useSelector(notifyMentionsOnlySelector);

export const useNotifyDms = () => useSelector(notifyDmsSelector);

export const useMessageJumpTarget = () =>
  useSelector(messageJumpTargetSelector);

export const useNotifyReplies = () => useSelector(notifyRepliesSelector);

export const useNotifyPlugins = () => useSelector(notifyPluginsSelector);

export const useVoiceChatSidebar = () =>
  useSelector(voiceChatSidebarDataSelector);

export const usePluginSlotDebug = () => useSelector(pluginSlotDebugSelector);

export const useIsShiftHeld = () => useSelector(isShiftHeldSelector);

export const useNotificationSounds = () =>
  useSelector(notificationSoundsSelector);

export const useMessageSentSound = () => useSelector(messageSentSoundSelector);

export const useIsChannelMuted = (channelId: number) =>
  useSelector((state: IRootState) => isChannelMutedSelector(state, channelId));
