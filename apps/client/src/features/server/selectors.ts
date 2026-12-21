import type { TConversationKey } from '@/types';
import { createSelector } from '@reduxjs/toolkit';
import {
  ChannelPermission,
  OWNER_ROLE_ID,
  Permission,
  PLUGIN_NOTIFICATIONS_CAPABILITY,
  PLUGIN_PAGES_CAPABILITY,
  PluginCapabilityType,
  PluginSlot,
  type TDesktopConnectionState,
  type TJoinedRole,
  type TPluginMenuSlot,
  type TPluginMetadata,
  type TPluginPage,
  type TPluginReactComponent,
  type TPluginStoreState
} from '@sharkord/shared';
import { createCachedSelector } from 're-reselect';
import { shallowEqual } from 'react-redux';
import {
  appLoadingSelector,
  hotkeysEnabledSelector,
  isAutoConnectingSelector,
  loadingPluginsSelector,
  mutedChannelIdsSelector,
  pluginUiSelector,
  selectedDmChannelIdSelector,
  selectedThreadSelector,
  threadSidebarDataSelector,
  threadSidebarOpenSelector,
  voiceChatSidebarOpenSelector
} from '../app/selectors';
import type { IRootState } from '../store';
import { categoriesSelector } from './categories/selectors';
import {
  channelByIdSelector,
  channelPermissionsSelector,
  channelReadStateByIdSelector,
  channelsByCategoryIdSelector,
  channelsReadStatesSelector,
  channelsSelector,
  currentVoiceChannelIdSelector,
  selectedChannelIdSelector
} from './channels/selectors';
import { directMessageByChannelIdSelector } from './dms/selectors';
import { emojisSelector } from './emojis/selectors';
import {
  canUsePluginRule,
  canViewChannel,
  channelAllows,
  getConversationKey,
  hasUnreadMentionInMessages,
  isFatalDisconnect,
  rolesCan
} from './helpers';
import {
  messagesByChannelIdSelector,
  messagesMapSelector,
  typingMapSelector
} from './messages/selectors';
import {
  pluginComponentsBySlotSelector,
  pluginComponentsSelector,
  pluginPagesSelector,
  pluginsMetadataSelector
} from './plugins/selectors';
import { rolesSelector } from './roles/selectors';
import { threadsOpenSelector } from './threads/selectors';
import type { TVoiceUser } from './types';
import {
  ownUserIdSelector,
  ownUserRoleIdsSelector,
  ownUserSelector,
  userByIdSelector,
  usersMapSelector,
  usersSelector
} from './users/selectors';
import {
  ownVoiceStateSelector,
  speakingUserIdsSelector,
  voiceChannelStateSelector,
  voiceMapSelector
} from './voice/selectors';

export const connectedSelector = (state: IRootState) => state.server.connected;

export const disconnectInfoSelector = (state: IRootState) =>
  state.server.disconnectInfo;

export const reconnectSelector = (state: IRootState) => state.server.reconnect;

export const reconnectingSelector = (state: IRootState) =>
  !!state.server.reconnect;

export const serverIdSelector = (state: IRootState) => state.server.serverId;

export const serverNameSelector = (state: IRootState) =>
  state.server.publicSettings?.name;

export const publicServerSettingsSelector = (state: IRootState) =>
  state.server.publicSettings;

export const pluginsEnabledSelector = (state: IRootState) =>
  !!state.server.publicSettings?.enablePlugins;

export const webRtcSimulcastEnabledSelector = (state: IRootState) =>
  !!state.server.publicSettings?.webRtcSimulcastEnabled;

export const infoSelector = (state: IRootState) => state.server.info;

export const activePluginPageSelector = (state: IRootState) =>
  state.server.activePluginPage;

export const dmsOpenSelector = (state: IRootState) => state.server.dmsOpen;

export const ownUserRolesSelector = createSelector(
  [ownUserSelector, rolesSelector],
  (ownUser, roles) => {
    if (!ownUser?.roleIds) return [];
    return roles.filter((role) => ownUser.roleIds.includes(role.id));
  }
);

export const isOwnUserOwnerSelector = createSelector(
  [ownUserRolesSelector],
  (ownUserRoles) => ownUserRoles.some((role) => role.id === OWNER_ROLE_ID)
);

export const visibleChannelsInCategorySelector = createCachedSelector(
  [
    (state: IRootState, categoryId: number) =>
      channelsByCategoryIdSelector(state, categoryId),
    channelPermissionsSelector,
    isOwnUserOwnerSelector,
    currentVoiceChannelIdSelector
  ],
  (channelsInCategory, channelPermissions, isOwner, currentVoiceChannelId) =>
    channelsInCategory.filter((channel) =>
      canViewChannel(
        channel,
        channelPermissions,
        isOwner,
        currentVoiceChannelId
      )
    )
)((_, categoryId: number) => categoryId);

export const hasVisibleChannelsInCategorySelector = (
  state: IRootState,
  categoryId: number
) => visibleChannelsInCategorySelector(state, categoryId).length > 0;

export const referenceableChannelsSelector = createSelector(
  [
    channelsSelector,
    channelPermissionsSelector,
    isOwnUserOwnerSelector,
    currentVoiceChannelIdSelector
  ],
  (channels, channelPermissions, isOwner, currentVoiceChannelId) =>
    channels
      .filter(
        (channel) =>
          !channel.isDm &&
          canViewChannel(
            channel,
            channelPermissions,
            isOwner,
            currentVoiceChannelId
          )
      )
      .sort((a, b) => a.position - b.position || a.id - b.id)
);

const DEFAULT_ARRAY: unknown[] = [];

export const userRolesSelector = createCachedSelector(
  [rolesSelector, userByIdSelector, (_: IRootState, userId: number) => userId],
  (roles, user) => {
    if (!user?.roleIds) return DEFAULT_ARRAY as TJoinedRole[];

    return roles.filter((role) => user.roleIds.includes(role.id));
  }
)((_, userId: number) => userId);

export const typingUsersByConversationKeySelector = createCachedSelector(
  [
    typingMapSelector,
    (_: IRootState, conversationKey: TConversationKey) => conversationKey,
    ownUserIdSelector,
    usersMapSelector
  ],
  (typingMap, conversationKey, ownUserId, usersMap) =>
    (typingMap[conversationKey] ?? (DEFAULT_ARRAY as number[]))
      .filter((id) => id !== ownUserId)
      .map((id) => usersMap[id])
      .filter((user) => !!user)
)((_, conversationKey: TConversationKey) => conversationKey);

export const hasSharingScreenUsersSelector = createCachedSelector(
  [voiceChannelStateSelector],
  (voiceState) => {
    if (!voiceState) return false;

    return Object.values(voiceState.users).some((u) => u.sharingScreen);
  }
)((_, channelId: number) => channelId);

export const voiceUsersByChannelIdSelector = createCachedSelector(
  [
    usersMapSelector,
    voiceChannelStateSelector,
    (_: IRootState, channelId: number) => channelId
  ],
  (usersMap, voiceState) => {
    if (!voiceState) return DEFAULT_ARRAY as TVoiceUser[];

    const voiceUsers: TVoiceUser[] = [];

    Object.entries(voiceState.users).forEach(([userIdStr, state]) => {
      const user = usersMap[Number(userIdStr)];

      if (user) {
        voiceUsers.push({
          ...user,
          state
        });
      }
    });

    return voiceUsers;
  }
)((_, channelId: number) => channelId);

export const ownVoiceUserSelector = createSelector(
  [
    ownUserIdSelector,
    (state: IRootState) => {
      const channelId = currentVoiceChannelIdSelector(state);

      if (channelId === undefined) return undefined;

      return voiceUsersByChannelIdSelector(state, channelId);
    }
  ],
  (ownUserId, voiceUsers) =>
    voiceUsers?.find((voiceUser) => voiceUser.id === ownUserId)
);

// this approach has some limitations but it should work for most cases
export const hasUnreadMentionsSelector = createCachedSelector(
  [
    channelReadStateByIdSelector,
    channelByIdSelector,
    messagesByChannelIdSelector,
    ownUserIdSelector,
    ownUserRoleIdsSelector
  ],
  (readState, channel, messages, ownUserId, ownRoleIds) => {
    if (!channel || !messages) return false;

    return hasUnreadMentionInMessages(
      readState,
      messages,
      ownUserId,
      ownRoleIds
    );
  }
)((_, channelId: number) => channelId);

export const categoryUnreadMessagesCountSelector = createCachedSelector(
  [visibleChannelsInCategorySelector, channelsReadStatesSelector],
  (channelsInCategory, readStatesMap) => {
    return channelsInCategory.reduce((total, channel) => {
      return total + (readStatesMap[channel.id] ?? 0);
    }, 0);
  }
)((_, categoryId: number) => categoryId);

export const categoryHasUnreadMentionsSelector = createCachedSelector(
  [
    visibleChannelsInCategorySelector,
    channelsReadStatesSelector,
    messagesMapSelector,
    ownUserIdSelector,
    ownUserRoleIdsSelector
  ],
  (channelsInCategory, readStatesMap, messagesMap, ownUserId, ownRoleIds) => {
    return channelsInCategory.some((channel) => {
      return hasUnreadMentionInMessages(
        readStatesMap[channel.id] ?? 0,
        messagesMap[getConversationKey({ channelId: channel.id })] ?? [],
        ownUserId,
        ownRoleIds
      );
    });
  }
)((_, categoryId: number) => categoryId);

export const visibleChannelsSelector = createSelector(
  [
    channelsSelector,
    channelPermissionsSelector,
    isOwnUserOwnerSelector,
    currentVoiceChannelIdSelector
  ],
  (channels, channelPermissions, isOwner, currentVoiceChannelId) =>
    channels.filter(
      (channel) =>
        channel.isDm ||
        canViewChannel(
          channel,
          channelPermissions,
          isOwner,
          currentVoiceChannelId
        )
    )
);

export const visibleChannelByIdSelector = createCachedSelector(
  [visibleChannelsSelector, (_: IRootState, channelId: number) => channelId],
  (channels, channelId) => channels.find((channel) => channel.id === channelId)
)((_, channelId: number) => channelId);

const unmutedVisibleChannelsSelector = createSelector(
  [visibleChannelsSelector, mutedChannelIdsSelector],
  (channels, mutedChannelIds) =>
    channels.filter((channel) => !mutedChannelIds.includes(channel.id))
);

export const totalUnreadCountSelector = createSelector(
  [unmutedVisibleChannelsSelector, channelsReadStatesSelector],
  (channels, readStates) =>
    channels.reduce(
      (total, channel) => total + (readStates[channel.id] ?? 0),
      0
    )
);

export const desktopConnectionStateSelector = createSelector(
  [
    connectedSelector,
    appLoadingSelector,
    loadingPluginsSelector,
    isAutoConnectingSelector,
    reconnectingSelector,
    disconnectInfoSelector
  ],
  (
    connected,
    appLoading,
    loadingPlugins,
    isAutoConnecting,
    reconnecting,
    disconnectInfo
  ): TDesktopConnectionState => {
    if (connected) {
      return 'connected';
    }

    if (appLoading || loadingPlugins || isAutoConnecting || reconnecting) {
      return 'connecting';
    }

    if (isFatalDisconnect(disconnectInfo)) {
      return 'disconnected';
    }

    return 'signed-out';
  }
);

const unreadMentionChannelIdsSelector = createSelector(
  [
    unmutedVisibleChannelsSelector,
    channelsReadStatesSelector,
    messagesMapSelector,
    ownUserIdSelector,
    ownUserRoleIdsSelector
  ],
  (channels, counts, messages, ownId, roles) => {
    const ids: number[] = [];

    for (const channel of channels) {
      const count = counts[channel.id] ?? 0;

      if (!count) continue;

      const key = getConversationKey({ channelId: channel.id });

      if (
        channel.isDm ||
        hasUnreadMentionInMessages(count, messages[key] ?? [], ownId, roles)
      ) {
        ids.push(channel.id);
      }
    }

    return ids;
  },
  { memoizeOptions: { resultEqualityCheck: shallowEqual } }
);

export const totalHasUnreadMentionsSelector = createSelector(
  unreadMentionChannelIdsSelector,
  (ids) => ids.length > 0
);

const pluginThreadSelector = createSelector(
  [
    threadSidebarDataSelector,
    threadsOpenSelector,
    selectedThreadSelector,
    visibleChannelsSelector
  ],
  (sidebar, threadsOpen, selected, channels) => {
    const thread = sidebar.isOpen ? sidebar : selected;

    if (!sidebar.isOpen && !threadsOpen) return undefined;
    if (!thread?.channelId || !thread.parentMessageId) return undefined;

    const { channelId, parentMessageId } = thread;

    if (!channels.some((channel) => channel.id === channelId)) return undefined;

    return { channelId, parentMessageId };
  },
  { memoizeOptions: { resultEqualityCheck: shallowEqual } }
);

const pluginDmSelector = createSelector(
  [dmsOpenSelector, selectedDmChannelIdSelector, visibleChannelsSelector],
  (open, id, channels) => {
    if (!open || !id) return undefined;

    return channels.some((channel) => channel.id === id && channel.isDm)
      ? id
      : undefined;
  }
);

const pluginChatSelector = createSelector(
  [
    visibleChannelsSelector,
    selectedChannelIdSelector,
    dmsOpenSelector,
    pluginDmSelector
  ],
  (channels, selectedId, dmsOpen, dmId) => {
    const channelId = dmsOpen ? dmId : selectedId;

    if (!channelId || !channels.some((channel) => channel.id === channelId)) {
      return undefined;
    }

    return getConversationKey({ channelId });
  }
);

const pluginThreadKeySelector = createSelector(
  pluginThreadSelector,
  (thread) => thread && getConversationKey(thread)
);

const pluginTypingSelector = (
  keySelector: (state: IRootState) => TConversationKey | undefined
) =>
  createSelector(
    (state: IRootState) => {
      const key = keySelector(state);

      if (!key) return DEFAULT_ARRAY as TPluginStoreState['users'];

      return typingUsersByConversationKeySelector(state, key);
    },
    (users) => users.map(({ id }) => id),
    { memoizeOptions: { resultEqualityCheck: shallowEqual } }
  );

const pluginPinsSelector = createSelector(
  (state: IRootState) => {
    const key = pluginChatSelector(state);
    const messages = messagesMapSelector(state);

    if (key && messages[key]) return messages[key];

    return DEFAULT_ARRAY as TPluginStoreState['loadedPinnedMessages'];
  },
  (messages) => {
    const pins = messages.filter((message) => message.pinned);

    return pins.length
      ? pins
      : (DEFAULT_ARRAY as TPluginStoreState['loadedPinnedMessages']);
  },
  { memoizeOptions: { resultEqualityCheck: shallowEqual } }
);

const pluginUnreadSelector = createSelector(
  [visibleChannelsSelector, channelsReadStatesSelector],
  (channels, counts) => {
    const unreadCounts: Record<number, number> = {};

    for (const { id } of channels) {
      unreadCounts[id] = counts[id] ?? 0;
    }

    return unreadCounts;
  }
);

const pluginVoiceSelector = createSelector(
  [visibleChannelsSelector, voiceMapSelector],
  (channels, voice) => {
    const visible: TPluginStoreState['voiceMap'] = {};

    for (const { id } of channels) {
      if (voice[id]) {
        visible[id] = voice[id];
      }
    }

    return visible;
  }
);

const pluginSpeakersSelector = createSelector(
  [speakingUserIdsSelector, currentVoiceChannelIdSelector, pluginVoiceSelector],
  (ids, channelId, voiceMap) => {
    const users = channelId && voiceMap[channelId]?.users;

    if (!users) return DEFAULT_ARRAY as number[];

    return ids.filter((id) => !!users[id]);
  },
  { memoizeOptions: { resultEqualityCheck: shallowEqual } }
);

const pluginPermissionsSelector = createSelector(
  [ownUserRolesSelector, isOwnUserOwnerSelector],
  (roles, owner) => {
    const permissions = Object.values(Permission);

    return permissions.filter((permission) =>
      rolesCan(roles, owner, permission)
    );
  }
);

const pluginChannelPermissionsSelector = createSelector(
  [
    visibleChannelsSelector,
    channelPermissionsSelector,
    isOwnUserOwnerSelector,
    currentVoiceChannelIdSelector
  ],
  (channels, access, owner, currentId) => {
    const result: TPluginStoreState['channelPermissions'] = {};
    const permissions = Object.values(ChannelPermission);

    for (const channel of channels) {
      result[channel.id] = permissions.filter((permission) =>
        channelAllows(
          channel,
          access[channel.id]?.permissions,
          owner,
          currentId,
          permission
        )
      );
    }

    return result;
  }
);

export const pluginNavigationSelector = createSelector(
  [
    selectedChannelIdSelector,
    pluginDmSelector,
    pluginThreadSelector,
    activePluginPageSelector,
    threadSidebarOpenSelector,
    voiceChatSidebarOpenSelector
  ],
  (
    selectedChannelId,
    selectedDmChannelId,
    activeThread,
    activePluginPage,
    threadSidebarOpen,
    voiceChatSidebarOpen
  ) => ({
    selectedChannelId,
    selectedDmChannelId,
    activeThread,
    activePluginPage,
    threadSidebarOpen,
    voiceChatSidebarOpen
  })
);

const pluginMessagesSelector = createSelector(
  [
    pluginUnreadSelector,
    totalUnreadCountSelector,
    unreadMentionChannelIdsSelector,
    pluginTypingSelector(pluginChatSelector),
    pluginTypingSelector(pluginThreadKeySelector),
    pluginPinsSelector
  ],
  (
    unreadCounts,
    totalUnreadCount,
    unreadMentionChannelIds,
    typingUserIds,
    threadTypingUserIds,
    loadedPinnedMessages
  ) => ({
    unreadCounts,
    totalUnreadCount,
    unreadMentionChannelIds,
    typingUserIds,
    threadTypingUserIds,
    loadedPinnedMessages
  })
);

// memoized because plugins are told to read this through the store's getState,
// and the standard way to consume an external store in react requires the
// snapshot to keep its identity while nothing has changed. rebuilding the object
// on every call makes useSyncExternalStore re-render forever
export const mapStateToPluginState = createSelector(
  [
    usersSelector,
    channelsSelector,
    categoriesSelector,
    rolesSelector,
    emojisSelector,
    pluginsMetadataSelector,
    ownUserIdSelector,
    currentVoiceChannelIdSelector,
    ownVoiceStateSelector,
    hotkeysEnabledSelector,
    publicServerSettingsSelector,
    pluginNavigationSelector,
    pluginMessagesSelector,
    pluginPermissionsSelector,
    pluginChannelPermissionsSelector,
    pluginVoiceSelector,
    pluginSpeakersSelector,
    pluginUiSelector
  ],
  (
    users,
    channels,
    categories,
    roles,
    emojis,
    plugins,
    ownUserId,
    currentVoiceChannelId,
    ownVoiceState,
    hotkeysEnabled,
    publicSettings,
    navigation,
    messages,
    permissions,
    channelPermissions,
    voiceMap,
    speakingUserIds,
    ui
  ): TPluginStoreState => ({
    ...navigation,
    ...messages,
    ...ui,
    permissions,
    channelPermissions,
    voiceMap,
    speakingUserIds,
    users,
    channels,
    categories,
    roles,
    emojis,
    plugins,
    ownUserId,
    currentVoiceChannelId,
    ownVoiceState,
    hotkeysEnabled,
    publicSettings
  })
);

export const pluginCapabilityAccessSelector = (state: IRootState) =>
  state.server.pluginCapabilityAccess;

const DEFAULT_HIDDEN_COMPONENTS: string[] = [];

export const hiddenPluginComponentsSelector = createSelector(
  [
    pluginCapabilityAccessSelector,
    ownUserRolesSelector,
    isOwnUserOwnerSelector
  ],
  (rules, ownUserRoles, isOwner) => {
    if (rules.length === 0) return DEFAULT_HIDDEN_COMPONENTS;

    const hidden = rules
      .filter(
        (rule) =>
          rule.type === PluginCapabilityType.COMPONENT &&
          !canUsePluginRule(rule, ownUserRoles, isOwner)
      )
      .map((rule) => `${rule.pluginId}:${rule.name}`);

    return hidden.length > 0 ? hidden : DEFAULT_HIDDEN_COMPONENTS;
  }
);

const canUsePluginsSelector = createSelector(
  [ownUserRolesSelector, isOwnUserOwnerSelector],
  (roles, owner) => rolesCan(roles, owner, Permission.USE_PLUGINS)
);

const DEFAULT_DIRECT_MESSAGE_PLUGINS: TPluginMetadata[] = [];

export const directMessagePluginsSelector = createSelector(
  [pluginsMetadataSelector, canUsePluginsSelector],
  (pluginsMetadata, canUsePlugins) => {
    if (!canUsePlugins) return DEFAULT_DIRECT_MESSAGE_PLUGINS;

    return pluginsMetadata.filter(({ directMessages }) => directMessages);
  }
);

export const isDirectMessageUnavailableSelector = createCachedSelector(
  [
    directMessagePluginsSelector,
    (state: IRootState, channelId: number) =>
      directMessageByChannelIdSelector(state, channelId)
  ],
  (directMessagePlugins, directMessage) => {
    if (!directMessage?.pluginId) return false;

    return !directMessagePlugins.some(
      ({ pluginId }) => pluginId === directMessage.pluginId
    );
  }
)((_: IRootState, channelId: number) => channelId);

type TPluginSlotEntry = [pluginId: string, components: TPluginReactComponent[]];

const DEFAULT_SLOT_ENTRIES: TPluginSlotEntry[] = [];

export const visiblePluginSlotEntriesSelector = createCachedSelector(
  [
    (state: IRootState, slotId: PluginSlot) =>
      pluginComponentsBySlotSelector(state, slotId),
    hiddenPluginComponentsSelector,
    canUsePluginsSelector,
    (_: IRootState, slotId: PluginSlot) => slotId
  ],
  (componentsBySlot, hidden, canUsePlugins, slotId) => {
    if (slotId !== PluginSlot.CONNECT_SCREEN && !canUsePlugins) {
      return DEFAULT_SLOT_ENTRIES;
    }

    const entries = Object.entries(componentsBySlot).filter(
      ([pluginId]) => !hidden.includes(`${pluginId}:${slotId}`)
    );

    return entries.length ? entries : DEFAULT_SLOT_ENTRIES;
  }
)((_: IRootState, slotId: PluginSlot) => slotId);

const createActiveRenderersSelector = <
  S extends PluginSlot.MESSAGE_RENDERER | PluginSlot.LINK_PREVIEW
>(
  slot: S
) =>
  createSelector(
    [
      pluginComponentsSelector,
      hiddenPluginComponentsSelector,
      canUsePluginsSelector
    ],
    (plugins, hidden, allowed) => {
      if (!allowed) return [];

      const entries = Object.entries(plugins);

      return entries.flatMap(([pluginId, slots]) => {
        const renderers = slots[slot];

        if (!renderers?.length || hidden.includes(`${pluginId}:${slot}`))
          return [];

        return [{ pluginId, renderers }];
      });
    }
  );

export const activeMessageRenderersSelector = createActiveRenderersSelector(
  PluginSlot.MESSAGE_RENDERER
);

const linkPreviewProvidersSelector = createActiveRenderersSelector(
  PluginSlot.LINK_PREVIEW
);

export const activeLinkPreviewsSelector = createSelector(
  [linkPreviewProvidersSelector, publicServerSettingsSelector],
  (providers, settings) =>
    settings?.enableLinkPreviews ? providers : undefined
);

export const pluginMenuEntriesSelector = createCachedSelector(
  pluginComponentsSelector,
  hiddenPluginComponentsSelector,
  (_: IRootState, slot: TPluginMenuSlot) => slot,
  (plugins, hidden, slot) => {
    const entries = Object.entries(plugins);

    return entries.filter(
      ([pluginId, slots]) =>
        slots[slot]?.length && !hidden.includes(`${pluginId}:${slot}`)
    );
  }
)((_, slot) => slot);

export type TSidebarPluginPage = {
  pluginId: string;
  pageId: string;
  label: string;
  icon?: TPluginPage['icon'];
};

const DEFAULT_SIDEBAR_PAGES: TSidebarPluginPage[] = [];

export const sidebarPluginPagesSelector = createSelector(
  [
    pluginPagesSelector,
    hiddenPluginComponentsSelector,
    ownUserRolesSelector,
    isOwnUserOwnerSelector
  ],
  (pluginPages, hidden, ownUserRoles, isOwner): TSidebarPluginPage[] => {
    if (!rolesCan(ownUserRoles, isOwner, Permission.USE_PLUGINS)) {
      return DEFAULT_SIDEBAR_PAGES;
    }

    const isVisible = (pluginId: string) =>
      !hidden.includes(`${pluginId}:${PLUGIN_PAGES_CAPABILITY}`);

    const pages = Object.entries(pluginPages)
      .filter(([pluginId]) => isVisible(pluginId))
      .flatMap(([pluginId, entries]) =>
        entries.map(({ id, label, icon }) => ({
          pluginId,
          pageId: id,
          label,
          icon
        }))
      );

    return pages;
  }
);

export const activeSidebarPluginPageSelector = createSelector(
  [activePluginPageSelector, sidebarPluginPagesSelector],
  (activePluginPage, sidebarPluginPages) =>
    sidebarPluginPages.find(
      ({ pluginId, pageId }) =>
        pluginId === activePluginPage?.pluginId &&
        pageId === activePluginPage.pageId
    )
);

export const isNothingOpenSelector = createSelector(
  [
    activeSidebarPluginPageSelector,
    threadsOpenSelector,
    selectedThreadSelector,
    dmsOpenSelector,
    selectedDmChannelIdSelector,
    selectedChannelIdSelector
  ],
  (
    activePluginPage,
    threadsOpen,
    selectedThread,
    dmsOpen,
    selectedDmChannelId,
    selectedChannelId
  ) => {
    if (activePluginPage) return false;
    if (threadsOpen) return !selectedThread;
    if (dmsOpen) return !selectedDmChannelId;

    return !selectedChannelId;
  }
);

export const canUsePluginUiSelector = createCachedSelector(
  [
    connectedSelector,
    pluginComponentsSelector,
    ownUserRolesSelector,
    isOwnUserOwnerSelector,
    (_: IRootState, pluginId: string) => pluginId
  ],
  (connected, components, roles, owner, pluginId) => {
    const slots = components[pluginId];

    if (!slots) return false;

    if (!connected) return Boolean(slots[PluginSlot.CONNECT_SCREEN]);

    return rolesCan(roles, owner, Permission.USE_PLUGINS);
  }
)((_state, pluginId) => pluginId);

export const canReceivePluginNotificationsSelector = createCachedSelector(
  [
    ownUserRolesSelector,
    isOwnUserOwnerSelector,
    (state: IRootState, pluginId: string) =>
      canUsePluginCapabilitySelector(
        state,
        pluginId,
        PluginCapabilityType.NOTIFICATION,
        PLUGIN_NOTIFICATIONS_CAPABILITY
      )
  ],
  (ownUserRoles, isOwner, canUseCapability) =>
    rolesCan(ownUserRoles, isOwner, Permission.USE_PLUGINS) && canUseCapability
)((_: IRootState, pluginId: string) => pluginId);

export const canUsePluginCapabilitySelector = createCachedSelector(
  [
    pluginCapabilityAccessSelector,
    ownUserRolesSelector,
    isOwnUserOwnerSelector,
    (_: IRootState, pluginId: string) => pluginId,
    (_: IRootState, _pluginId: string, type: PluginCapabilityType) => type,
    (
      _: IRootState,
      _pluginId: string,
      _type: PluginCapabilityType,
      name: string
    ) => name
  ],
  (rules, ownUserRoles, isOwner, pluginId, type, name) => {
    const rule = rules.find(
      (candidate) =>
        candidate.pluginId === pluginId &&
        candidate.type === type &&
        candidate.name === name
    );

    if (!rule) {
      return (
        type === PluginCapabilityType.COMPONENT ||
        type === PluginCapabilityType.NOTIFICATION
      );
    }

    return canUsePluginRule(rule, ownUserRoles, isOwner);
  }
)(
  (_: IRootState, pluginId: string, type: PluginCapabilityType, name: string) =>
    `${pluginId}:${type}:${name}`
);

type TUserSettingsPlugin = {
  pluginId: string;
  name: string;
  logo?: string;
};

const DEFAULT_USER_SETTINGS_PLUGINS: TUserSettingsPlugin[] = [];

export const userSettingsPluginsSelector = createSelector(
  [
    pluginComponentsSelector,
    pluginsMetadataSelector,
    hiddenPluginComponentsSelector
  ],
  (pluginComponents, pluginsMetadata, hiddenComponents) => {
    const plugins = Object.entries(pluginComponents)
      .filter(
        ([pluginId, slots]) =>
          !!slots[PluginSlot.USER_SETTINGS]?.length &&
          !hiddenComponents.includes(`${pluginId}:${PluginSlot.USER_SETTINGS}`)
      )
      .map(([pluginId]) => {
        const metadata = pluginsMetadata.find(
          (entry) => entry.pluginId === pluginId
        );

        return {
          pluginId,
          name: metadata?.name ?? pluginId,
          logo: metadata?.avatarUrl
        };
      });

    return plugins.length > 0 ? plugins : DEFAULT_USER_SETTINGS_PLUGINS;
  }
);

// no need to cache this as it is only used from actions
// if in the future you need to use this in a performance-critical path, memoize it
export const isThreadOpenSelector = (
  state: IRootState,
  parentMessageId: number
) => {
  const threadSidebar = threadSidebarDataSelector(state);
  const threadsOpen = threadsOpenSelector(state);
  const selectedThread = selectedThreadSelector(state);

  const isInSidebar =
    threadSidebar.isOpen && threadSidebar.parentMessageId === parentMessageId;
  const isInMainView =
    threadsOpen && selectedThread?.parentMessageId === parentMessageId;

  return isInSidebar || isInMainView;
};

export const ownVoiceChannelIdElsewhereSelector = createSelector(
  [voiceMapSelector, ownUserIdSelector, currentVoiceChannelIdSelector],
  (voiceMap, ownUserId, currentVoiceChannelId) => {
    if (currentVoiceChannelId || !ownUserId) return undefined;

    const channelId = Object.keys(voiceMap).find(
      (id) => voiceMap[Number(id)].users[ownUserId]
    );

    if (!channelId) return undefined;

    return Number(channelId);
  }
);
