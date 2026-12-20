import type { TConversation } from '@/types';
import {
  ChannelPermission,
  Permission,
  type PluginSlot,
  type TPluginMenuSlot,
  type TPluginMessageComponent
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
import { channelAllows, getConversationKey, rolesCan } from './helpers';
import { pluginMessageComponentsSelector } from './plugins/selectors';
import {
  activeLinkPreviewsSelector,
  activeMessageRenderersSelector,
  activePluginPageSelector,
  activeSidebarPluginPageSelector,
  canUsePluginUiSelector,
  categoryHasUnreadMentionsSelector,
  categoryUnreadMessagesCountSelector,
  connectedSelector,
  desktopConnectionStateSelector,
  directMessagePluginsSelector,
  disconnectInfoSelector,
  dmsOpenSelector,
  hasSharingScreenUsersSelector,
  hasUnreadMentionsSelector,
  hasVisibleChannelsInCategorySelector,
  hiddenPluginComponentsSelector,
  infoSelector,
  isDirectMessageUnavailableSelector,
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
  visiblePluginSlotEntriesSelector,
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

export const useCanOpenPluginDialog = (pluginId: string) =>
  useSelector((state: IRootState) => canUsePluginUiSelector(state, pluginId));

export const useVisiblePluginSlotEntries = (slotId: PluginSlot) =>
  useSelector((state: IRootState) =>
    visiblePluginSlotEntriesSelector(state, slotId)
  );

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

export const useChannelCan = (channelId: number | undefined) => {
  const access = useChannelPermissionsById(channelId || -1);
  const isOwner = useIsOwnUserOwner();
  const channel = useChannelById(channelId || -1);
  const currentVoiceChannelId = useCurrentVoiceChannelId();

  return useCallback(
    (permission: ChannelPermission) =>
      channelAllows(
        channel,
        access.permissions,
        isOwner,
        currentVoiceChannelId,
        permission
      ),
    [access, isOwner, channel, currentVoiceChannelId]
  );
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

export const useActivePluginPage = () => useSelector(activePluginPageSelector);

export const useSidebarPluginPages = () =>
  useSelector(sidebarPluginPagesSelector);

export const useDmsOpen = () => useSelector(dmsOpenSelector);

export const useIsNothingOpen = () => useSelector(isNothingOpenSelector);

export const useActiveSidebarPluginPage = () =>
  useSelector(activeSidebarPluginPageSelector);

export const useActiveLinkPreviews = () =>
  useSelector(activeLinkPreviewsSelector);

export const useRendersPluginMessageComponents = (
  pluginId: string | null,
  components: TPluginMessageComponent[] | null
) => {
  const can = useCan();
  const messageComponents = useSelector(pluginMessageComponentsSelector);

  if (!pluginId || !components?.length) return false;
  if (!can(Permission.USE_PLUGINS)) return false;

  const pluginComponents = messageComponents[pluginId];

  if (!pluginComponents) return false;

  return components.some(({ name }) => name in pluginComponents);
};

export const useActiveMessageRenderers = () =>
  useSelector(activeMessageRenderersSelector);

export const useUserSettingsPlugins = () =>
  useSelector(userSettingsPluginsSelector);

export const useDirectMessagePlugins = () =>
  useSelector(directMessagePluginsSelector);

export const useIsDirectMessageUnavailable = (channelId: number) =>
  useSelector((state: IRootState) =>
    isDirectMessageUnavailableSelector(state, channelId)
  );
