import type { TConversation } from '@/types';
import {
  ChannelPermission,
  Permission,
  type TPluginMenuSlot
} from '@sharkord/shared';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { IRootState } from '../store';
import {
  useChannelById,
  useChannelPermissionsById,
  useCurrentVoiceChannelId
} from './channels/hooks';
import { channelReadStateByIdSelector } from './channels/selectors';
import { getConversationKey, rolesCan } from './helpers';
import {
  activeFullscreenPluginIdSelector,
  activePluginPageIdSelector,
  activePluginPageSelector,
  categoryHasUnreadMentionsSelector,
  categoryUnreadMessagesCountSelector,
  connectedSelector,
  desktopConnectionStateSelector,
  disconnectInfoSelector,
  dmsOpenSelector,
  hasSharingScreenUsersSelector,
  hasUnreadMentionsSelector,
  hasVisibleChannelsInCategorySelector,
  hiddenPluginComponentsSelector,
  infoSelector,
  isNothingOpenSelector,
  isOwnUserOwnerSelector,
  ownUserRolesSelector,
  ownVoiceUserSelector,
  pluginMenuEntriesSelector,
  pluginsEnabledSelector,
  publicServerSettingsSelector,
  reconnectingSelector,
  reconnectSelector,
  referenceableChannelsSelector,
  serverIdSelector,
  serverNameSelector,
  sidebarPluginPagesSelector,
  totalHasUnreadMentionsSelector,
  totalUnreadCountSelector,
  typingUsersByConversationKeySelector,
  userRolesSelector,
  userSettingsPluginsSelector,
  voiceUsersByChannelIdSelector,
  webRtcSimulcastEnabledSelector
} from './selectors';

export const useIsConnected = () => useSelector(connectedSelector);

export const useIsReconnecting = () => useSelector(reconnectingSelector);

export const useReconnectState = () => useSelector(reconnectSelector);

export const useDisconnectInfo = () => useSelector(disconnectInfoSelector);

export const useServerId = () => useSelector(serverIdSelector);

export const useServerName = () => useSelector(serverNameSelector);

export const useTotalUnreadCount = () => useSelector(totalUnreadCountSelector);

export const useDesktopConnectionState = () =>
  useSelector(desktopConnectionStateSelector);

export const useTotalHasUnreadMentions = () =>
  useSelector(totalHasUnreadMentionsSelector);

export const usePublicServerSettings = () =>
  useSelector(publicServerSettingsSelector);

export const useWebRtcSimulcastEnabled = () =>
  useSelector(webRtcSimulcastEnabledSelector);

export const useOwnUserRoles = () => useSelector(ownUserRolesSelector);

export const usePluginMenuEntries = (slot: TPluginMenuSlot) =>
  useSelector((state: IRootState) => pluginMenuEntriesSelector(state, slot));

export const useHiddenPluginComponents = () =>
  useSelector(hiddenPluginComponentsSelector);

export const useInfo = () => useSelector(infoSelector);

export const useIsOwnUserOwner = () => useSelector(isOwnUserOwnerSelector);

export const useReferenceableChannels = () =>
  useSelector(referenceableChannelsSelector);

export const usePluginsEnabled = () => useSelector(pluginsEnabledSelector);

export const useCan = () => {
  const ownUserRoles = useOwnUserRoles();
  const isOwner = useIsOwnUserOwner();

  // TODO: maybe this can can recieve both Permission and ChannelPermission?
  const can = useCallback(
    (permission: Permission | Permission[]) =>
      rolesCan(ownUserRoles, isOwner, permission),
    [ownUserRoles, isOwner]
  );

  return can;
};

// a moderator move can put the user in a voice channel they cannot see, where the
// server still honours these, so VIEW must not gate them there
const VOICE_CHANNEL_PERMISSIONS = new Set([
  ChannelPermission.SPEAK,
  ChannelPermission.WEBCAM,
  ChannelPermission.SHARE_SCREEN
]);

export const useChannelCan = (channelId: number | undefined) => {
  const ownUserRoles = useChannelPermissionsById(channelId || -1);
  const isOwner = useIsOwnUserOwner();
  const channel = useChannelById(channelId || -1);
  const currentVoiceChannelId = useCurrentVoiceChannelId();

  const can = useCallback(
    (permission: ChannelPermission) => {
      if (isOwner || !channel || !channel?.private) return true;

      const isInVoiceChannel =
        channelId !== undefined && channelId === currentVoiceChannelId;
      const ignoreView =
        isInVoiceChannel && VOICE_CHANNEL_PERMISSIONS.has(permission);

      // if VIEW is false, no other permission matters
      if (
        !ignoreView &&
        ownUserRoles.permissions[ChannelPermission.VIEW_CHANNEL] === false
      )
        return false;

      return ownUserRoles.permissions[permission] === true;
    },
    [ownUserRoles, isOwner, channel, channelId, currentVoiceChannelId]
  );

  return can;
};

// Returns true if the user can view at least one of the channels in the category
export const useHasVisibleChannelsInCategory = (categoryId: number) =>
  useSelector((state: IRootState) =>
    hasVisibleChannelsInCategorySelector(state, categoryId)
  );

export const useUserRoles = (userId: number) =>
  useSelector((state: IRootState) => userRolesSelector(state, userId));

export const useTypingUsers = (conversation: TConversation) => {
  const conversationKey = getConversationKey(conversation);

  return useSelector((state: IRootState) =>
    typingUsersByConversationKeySelector(state, conversationKey)
  );
};

export const useVoiceUsersByChannelId = (channelId: number) =>
  useSelector((state: IRootState) =>
    voiceUsersByChannelIdSelector(state, channelId)
  );

export const useOwnVoiceUser = () => useSelector(ownVoiceUserSelector);

export const useUnreadMessagesCount = (channelId: number) =>
  useSelector((state: IRootState) =>
    channelReadStateByIdSelector(state, channelId)
  );

export const useCategoryUnreadMessagesCount = (categoryId: number) =>
  useSelector((state: IRootState) =>
    categoryUnreadMessagesCountSelector(state, categoryId)
  );

export const useCategoryHasUnreadMentions = (categoryId: number) =>
  useSelector((state: IRootState) =>
    categoryHasUnreadMentionsSelector(state, categoryId)
  );

export const useCategoryUnreadData = (categoryId: number) => {
  const unreadCount = useCategoryUnreadMessagesCount(categoryId);
  const hasUnreadMentions = useCategoryHasUnreadMentions(categoryId);

  return useMemo(
    () => ({ unreadCount, hasUnreadMentions }),
    [unreadCount, hasUnreadMentions]
  );
};

export const useHasSharingScreenUsers = (channelId: number) =>
  useSelector((state: IRootState) =>
    hasSharingScreenUsersSelector(state, channelId)
  );

export const useHasUnreadMentions = (channelId: number) =>
  useSelector((state: IRootState) =>
    hasUnreadMentionsSelector(state, channelId)
  );

export const useActiveFullscreenPluginId = () =>
  useSelector(activeFullscreenPluginIdSelector);

export const useActivePluginPageId = () =>
  useSelector(activePluginPageIdSelector);

export const useSidebarPluginPages = () =>
  useSelector(sidebarPluginPagesSelector);

export const useDmsOpen = () => useSelector(dmsOpenSelector);

export const useIsNothingOpen = () => useSelector(isNothingOpenSelector);

export const useActivePluginPage = () => useSelector(activePluginPageSelector);

export const useUserSettingsPlugins = () =>
  useSelector(userSettingsPluginsSelector);
