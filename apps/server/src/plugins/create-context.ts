import type {
  PluginContext,
  TCreateStreamOptions,
  TExternalStreamHandle,
  TPluginHttpMethod,
  TPluginHttpRouteHandler,
  TPluginHttpRouteOptions,
  TPluginSlotRequirements,
  TSearchPluginMessagesOptions,
  UnloadPluginContext,
  UpgradePluginContext
} from '@sharkord/plugin-sdk';
import {
  PluginCapabilityType,
  ServerEvents,
  StreamKind,
  type ChannelPermission,
  type Permission
} from '@sharkord/shared';
import { publishVoicePresence } from '../db/publishers';
import { channelUserCan } from '../db/queries/channels';
import {
  deletePluginUserData,
  getPluginUserData,
  setPluginUserData,
  updatePluginUserData
} from '../db/queries/plugin-user-data';
import { getRole, getRoles, userCan } from '../db/queries/roles';
import { getPublicSettings } from '../db/queries/server';
import { getPublicUserById, getPublicUsers } from '../db/queries/users';
import { getPluginVoiceRuntime } from '../helpers/get-plugin-voice-runtime';
import { canUseCapability } from '../helpers/plugin-capability-access';
import { updateUserProfile } from '../helpers/update-user-profile';
import {
  disconnectVoiceUser,
  loadVoiceMoveDestination,
  moveVoiceUser,
  setVoiceServerMute
} from '../helpers/voice-moderation';
import { VoiceRuntime } from '../runtimes/voice';
import { pubsub } from '../utils/pubsub';
import { consumeVoiceProducer } from './actions/consume-voice-producer';
import { createPluginMessage } from './actions/create-plugin-message';
import { createPluginWebRtcTransport } from './actions/create-plugin-webrtc-transport';
import {
  deletePluginMessage,
  deletePluginMessages
} from './actions/delete-plugin-message';
import { editPluginMessage } from './actions/edit-plugin-message';
import { getPluginFilePath } from './actions/get-plugin-file-path';
import {
  banPluginUser,
  kickPluginUser,
  unbanPluginUser
} from './actions/moderate-plugin-user';
import { setPluginMessagePinned } from './actions/pin-plugin-message';
import {
  deletePluginStorage,
  getPluginStorage,
  listPluginStorageEntries,
  setPluginStorage,
  updatePluginStorage
} from './actions/plugin-storage';
import {
  getPluginThread,
  listPluginThreads,
  setPluginThreadFollow
} from './actions/plugin-threads';
import {
  pushToAllPluginClients,
  pushToChannelPluginClients,
  pushToPermissionPluginClients,
  pushToPluginClients,
  pushToVoiceChannelPluginClients
} from './actions/push-to-plugin-clients';
import {
  addPluginReaction,
  removePluginReaction
} from './actions/react-plugin-message';
import {
  getPluginConversationWith,
  listPluginConversations
} from './actions/read-plugin-dms';
import {
  getPluginMessage,
  listPluginMessages,
  searchPluginMessages
} from './actions/read-plugin-messages';
import { sendPluginDirectMessage } from './actions/send-plugin-direct-message';
import { sendPluginNotification } from './actions/send-plugin-notification';
import { sendPluginVoiceReaction } from './actions/send-plugin-voice-reaction';
import { setPluginMessageComponents } from './actions/set-plugin-message-components';
import {
  assignPluginUserRole,
  removePluginUserRole
} from './actions/set-plugin-user-role';
import {
  clearPluginChannelPermissions,
  createPluginCategory,
  createPluginChannel,
  deletePluginCategory,
  deletePluginChannel,
  getPluginCategory,
  getPluginChannel,
  getPluginChannelPermissions,
  listPluginCategories,
  listPluginChannels,
  reorderPluginChannels,
  setPluginChannelPermissions,
  updatePluginCategory,
  updatePluginChannel
} from './actions/write-plugin-channels';
import {
  createPluginEmoji,
  deletePluginEmoji
} from './actions/write-plugin-emojis';
import { createPluginInvite } from './actions/write-plugin-invites';
import {
  createPluginRole,
  updatePluginRole
} from './actions/write-plugin-roles';
import { eventBus } from './event-bus';
import type { ScopedLogger } from './plugin-logger';

type TContextDependencies = {
  signal: AbortSignal;
  api: PluginContext['api'];
  tasks: PluginContext['tasks'];
  pluginId: string;
  dataPath: string;
  scopedLogger: ScopedLogger;
  pluginPath: string;
  registerPermissions: PluginContext['permissions']['register'];
  registerAction: PluginContext['actions']['register'];
  registerCommand: PluginContext['commands']['register'];
  registerDirectMessageHandler: PluginContext['dms']['onMessage'];
  registerSettings: PluginContext['settings']['register'];
  registerBeforeFileSave: PluginContext['hooks']['onBeforeFileSave'];
  registerBeforeMessageSave: PluginContext['hooks']['onBeforeMessageSave'];
  registerBeforeChannelCreate: PluginContext['hooks']['onBeforeChannelCreate'];
  registerBeforeVoiceJoin: PluginContext['hooks']['onBeforeVoiceJoin'];
  registerBeforeLogin: PluginContext['hooks']['onBeforeLogin'];
  registerBeforeReaction: PluginContext['hooks']['onBeforeReaction'];
  registerBeforeProfileUpdate: PluginContext['hooks']['onBeforeProfileUpdate'];
  registerBeforeChannelDelete: PluginContext['hooks']['onBeforeChannelDelete'];
  registerBeforeMessageDelete: PluginContext['hooks']['onBeforeMessageDelete'];
  registerHttpRoute: PluginContext['http']['register'];
  setUiEnabled: (
    enabled: boolean,
    requirements?: TPluginSlotRequirements
  ) => void;
};

const createStream = (
  pluginId: string,
  scopedLogger: ScopedLogger,
  options: TCreateStreamOptions
): TExternalStreamHandle => {
  const channel = getPluginVoiceRuntime(options.channelId);
  const producers = options.producers ?? {};

  const streamId = channel.createExternalStream({
    title: options.title,
    key: options.key,
    pluginId,
    avatarUrl: options.avatarUrl,
    bannerUrl: options.bannerUrl,
    ownerUserId: options.ownerUserId,
    producers,
    videoLayers: options.videoLayers,
    component: options.component
  });

  const stream = channel.getState().externalStreams[streamId]!;

  publishVoicePresence(channel, ServerEvents.VOICE_ADD_EXTERNAL_STREAM, {
    channelId: options.channelId,
    streamId,
    stream
  });

  for (const [kind, producer] of [
    [StreamKind.EXTERNAL_AUDIO, producers.audio],
    [StreamKind.EXTERNAL_VIDEO, producers.video]
  ] as const) {
    if (!producer) continue;

    pubsub.publishForChannel(
      options.channelId,
      ServerEvents.VOICE_NEW_PRODUCER,
      { channelId: options.channelId, remoteId: streamId, kind }
    );
  }

  const label = `'${options.title}' (key: ${options.key}, id: ${streamId})`;

  scopedLogger.debug(
    `Created external stream ${label} with tracks: audio=${!!producers.audio}, video=${!!producers.video}`
  );

  return {
    streamId,
    remove: () => {
      channel.removeExternalStream(streamId);

      scopedLogger.debug(`Removed external stream ${label}`);
    },
    update: (updateOptions) => {
      channel.updateExternalStream(streamId, updateOptions);

      scopedLogger.debug(`Updated external stream ${label}`);
    }
  };
};

const createUnloadContext = ({
  pluginId,
  scopedLogger,
  pluginPath,
  dataPath,
  setUiEnabled
}: Pick<
  TContextDependencies,
  'pluginId' | 'scopedLogger' | 'pluginPath' | 'dataPath' | 'setUiEnabled'
>): UnloadPluginContext => ({
  path: pluginPath,
  dataPath,
  logger: scopedLogger,
  // TODO: deprecate this in favor of ctx.logger.* (e.g. ctx.logger.debug)
  // deprecated flat aliases (ctx.log / ctx.debug / ctx.error), kept so existing
  // plugins keep working. ctx.logger.* is the supported form
  ...scopedLogger,
  ui: {
    enable: (requirements) => setUiEnabled(true, requirements),
    disable: () => setUiEnabled(false)
  },
  voice: {
    getRouter: (channelId: number) =>
      getPluginVoiceRuntime(channelId).getRouter(),
    createWebRtcTransport: async (channelId: number) =>
      createPluginWebRtcTransport(pluginId, channelId),
    createStream: (options: TCreateStreamOptions) =>
      createStream(pluginId, scopedLogger, options),
    getListenInfo: () => VoiceRuntime.getListenInfo(),
    getState: (channelId: number) =>
      getPluginVoiceRuntime(channelId).getState(),
    getProducers: (channelId: number) =>
      getPluginVoiceRuntime(channelId).listProducers(),
    consume: (options) => consumeVoiceProducer(pluginId, scopedLogger, options),
    react: async (channelId, userId, emoji) =>
      sendPluginVoiceReaction(channelId, userId, emoji),
    move: async (userId, channelId) => {
      await loadVoiceMoveDestination(channelId);
      await moveVoiceUser(userId, channelId);
    },
    disconnect: async (userId) => disconnectVoiceUser(userId),
    setServerMute: async (userId, muted) => setVoiceServerMute(userId, muted)
  },
  storage: {
    get: async <T = unknown>(key: string) =>
      (await getPluginStorage(pluginId, key)) as T | undefined,
    set: async (key, value) => setPluginStorage(pluginId, key, value),
    update: async <T = unknown>(
      key: string,
      updater: (current: T | undefined) => T | undefined
    ) =>
      (await updatePluginStorage(
        pluginId,
        key,
        updater as (current: unknown) => unknown
      )) as T | undefined,
    delete: async (key) => deletePluginStorage(pluginId, key),
    list: async (options) => listPluginStorageEntries(pluginId, options)
  },
  messages: {
    send: async (channelId, content, options) =>
      createPluginMessage({
        pluginId,
        channelId,
        content,
        parentMessageId: options?.parentMessageId,
        replyToMessageId: options?.replyToMessageId,
        files: options?.files,
        previews: options?.previews,
        components: options?.components
      }),
    edit: async (messageId, content, options) =>
      editPluginMessage({
        pluginId,
        messageId,
        content,
        previews: options?.previews
      }),
    setComponents: async (messageId, components) =>
      setPluginMessageComponents(pluginId, messageId, components),
    delete: async (messageId) => deletePluginMessage({ pluginId, messageId }),
    deleteMany: async (messageIds) =>
      deletePluginMessages(pluginId, messageIds),
    get: async (messageId, options) =>
      getPluginMessage(pluginId, messageId, options),
    list: async (options) => listPluginMessages(pluginId, options),
    search: async (query: string, options?: TSearchPluginMessagesOptions) => {
      const { messages } = await searchPluginMessages(pluginId, query, options);

      return messages;
    },
    searchPage: (query: string, options?: TSearchPluginMessagesOptions) =>
      searchPluginMessages(pluginId, query, options),
    pin: async (messageId: number) =>
      setPluginMessagePinned(pluginId, messageId, true),
    unpin: async (messageId: number) =>
      setPluginMessagePinned(pluginId, messageId, false),
    react: async (messageId: number, emoji: string) =>
      addPluginReaction(pluginId, messageId, emoji),
    unreact: async (messageId: number, emoji: string) =>
      removePluginReaction(pluginId, messageId, emoji)
  }
});

const createUpgradeContext = ({
  pluginId,
  scopedLogger,
  pluginPath,
  dataPath,
  signal
}: Pick<
  TContextDependencies,
  'pluginId' | 'scopedLogger' | 'pluginPath' | 'dataPath' | 'signal'
>): UpgradePluginContext => ({
  pluginId,
  signal,
  path: pluginPath,
  dataPath,
  logger: scopedLogger,
  ...scopedLogger
});

const createContext = (deps: TContextDependencies): PluginContext => {
  const { pluginId, registerHttpRoute } = deps;

  const bindHttpMethod =
    (method: TPluginHttpMethod) =>
    (
      routePath: string,
      handler: TPluginHttpRouteHandler,
      options?: TPluginHttpRouteOptions
    ) =>
      registerHttpRoute(method, routePath, handler, options);

  return {
    pluginId,
    signal: deps.signal,
    ...createUnloadContext(deps),
    api: deps.api,
    tasks: deps.tasks,
    events: {
      on: (event, handler) => eventBus.register(pluginId, event, handler),
      off: (event, handler) => eventBus.unregister(pluginId, event, handler)
    },
    actions: { register: deps.registerAction },
    commands: { register: deps.registerCommand },
    dms: {
      onMessage: deps.registerDirectMessageHandler,
      send: async (userId, content, options) =>
        sendPluginDirectMessage(pluginId, userId, content, options),
      list: async (options) => listPluginConversations(pluginId, options),
      get: async (userId) => getPluginConversationWith(pluginId, userId)
    },
    settings: { register: deps.registerSettings },
    hooks: {
      onBeforeFileSave: deps.registerBeforeFileSave,
      onBeforeMessageSave: deps.registerBeforeMessageSave,
      onBeforeChannelCreate: deps.registerBeforeChannelCreate,
      onBeforeVoiceJoin: deps.registerBeforeVoiceJoin,
      onBeforeLogin: deps.registerBeforeLogin,
      onBeforeReaction: deps.registerBeforeReaction,
      onBeforeProfileUpdate: deps.registerBeforeProfileUpdate,
      onBeforeChannelDelete: deps.registerBeforeChannelDelete,
      onBeforeMessageDelete: deps.registerBeforeMessageDelete
    },
    http: {
      register: registerHttpRoute,
      get: bindHttpMethod('GET'),
      post: bindHttpMethod('POST'),
      patch: bindHttpMethod('PATCH'),
      delete: bindHttpMethod('DELETE'),
      options: bindHttpMethod('OPTIONS')
    },
    permissions: {
      register: deps.registerPermissions,
      has: async (userId: number, key: string) =>
        canUseCapability(
          userId,
          pluginId,
          PluginCapabilityType.PERMISSION,
          key
        ),
      requiresPermission: async (userId: number, key: string) => {
        const allowed = await canUseCapability(
          userId,
          pluginId,
          PluginCapabilityType.PERMISSION,
          key
        );

        if (!allowed) {
          throw new Error('Missing plugin permission.');
        }
      },
      userCan: async (userId: number, permission: Permission) =>
        userCan(userId, permission),
      userCanInChannel: async (
        userId: number,
        channelId: number,
        permission: ChannelPermission
      ) => channelUserCan(channelId, userId, permission)
    },
    roles: {
      list: async () => getRoles(),
      get: async (roleId: number) => getRole(roleId),
      create: async (input) => createPluginRole(input),
      update: async (roleId, values) => updatePluginRole(roleId, values),
      assign: async (userId: number, roleId: number) =>
        assignPluginUserRole(userId, roleId),
      remove: async (userId: number, roleId: number) =>
        removePluginUserRole(userId, roleId)
    },
    notifications: {
      send: async (userIds, notification) =>
        sendPluginNotification(pluginId, userIds, notification)
    },
    threads: {
      list: async (options) => listPluginThreads(pluginId, options),
      get: async (parentMessageId, options) =>
        getPluginThread(pluginId, parentMessageId, options),
      follow: async (parentMessageId, userId) =>
        setPluginThreadFollow(pluginId, parentMessageId, userId, true),
      unfollow: async (parentMessageId, userId) =>
        setPluginThreadFollow(pluginId, parentMessageId, userId, false)
    },
    push: {
      toUser: (userId: number, data: unknown) =>
        pushToPluginClients(pluginId, [userId], data),
      toUsers: (userIds: number[], data: unknown) =>
        pushToPluginClients(pluginId, userIds, data),
      toAll: (data: unknown) => pushToAllPluginClients(pluginId, data),
      toChannel: async (channelId: number, data: unknown) =>
        pushToChannelPluginClients(pluginId, channelId, data),
      toPermission: async (permission: string, data: unknown) =>
        pushToPermissionPluginClients(pluginId, permission, data),
      toVoiceChannel: (channelId: number, data: unknown) =>
        pushToVoiceChannelPluginClients(pluginId, channelId, data)
    },
    userData: {
      get: async (userId: number) => getPluginUserData(pluginId, userId),
      set: async (userId: number, data: Record<string, unknown>) =>
        setPluginUserData(pluginId, userId, data),
      update: async (userId, updater) =>
        updatePluginUserData(pluginId, userId, updater),
      delete: async (userId: number) => deletePluginUserData(pluginId, userId)
    },
    users: {
      list: async () => getPublicUsers(),
      get: async (userId: number) => getPublicUserById(userId),
      update: async (userId, values) => updateUserProfile(userId, values),
      ban: async (userId: number, reason?: string) =>
        banPluginUser(userId, reason),
      unban: async (userId: number) => unbanPluginUser(userId),
      kick: async (userId: number, reason?: string) =>
        kickPluginUser(userId, reason)
    },
    channels: {
      list: async (options) => listPluginChannels(options),
      get: async (channelId, options) => getPluginChannel(channelId, options),
      create: async (input) => createPluginChannel(input),
      update: async (channelId, values) =>
        updatePluginChannel(channelId, values),
      delete: async (channelId) => deletePluginChannel(channelId),
      reorder: async (categoryId, channelIds) =>
        reorderPluginChannels(categoryId, channelIds),
      getPermissions: async (channelId) =>
        getPluginChannelPermissions(channelId),
      setPermissions: async (channelId, target, permissions) =>
        setPluginChannelPermissions(channelId, target, permissions),
      clearPermissions: async (channelId, target) =>
        clearPluginChannelPermissions(channelId, target)
    },
    invites: {
      create: async (input) => createPluginInvite(input)
    },
    emojis: {
      create: async (input) => createPluginEmoji(pluginId, input),
      delete: async (emojiId) => deletePluginEmoji(emojiId)
    },
    files: {
      getPath: async (fileId: number) => getPluginFilePath(pluginId, fileId)
    },
    categories: {
      list: async () => listPluginCategories(),
      get: async (categoryId: number) => getPluginCategory(categoryId),
      create: async (name) => createPluginCategory(name),
      update: async (categoryId, name) =>
        updatePluginCategory(categoryId, name),
      delete: async (categoryId) => deletePluginCategory(categoryId)
    },
    server: {
      getSettings: async () => getPublicSettings()
    }
  };
};

export { createContext, createUnloadContext, createUpgradeContext };
export type { TContextDependencies };
