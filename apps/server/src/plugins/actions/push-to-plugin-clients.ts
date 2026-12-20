import {
  ChannelPermission,
  PLUGIN_PUSH_MAX_BYTES,
  ServerEvents,
  type TPluginPushEvent
} from '@sharkord/shared';
import { getAffectedOnlineUserIdsForChannel } from '../../db/queries/channels';
import { getUserIdsWithPluginPermission } from '../../helpers/plugin-capability-access';
import { VoiceRuntime } from '../../runtimes/voice';
import { invariant } from '../../utils/invariant';
import { pubsub } from '../../utils/pubsub';
import { getOnlineUserIds } from '../../utils/wss';
import { canPluginSeeChannel } from './plugin-channel-access';

const assertPushSize = (data: unknown) => {
  invariant(
    Buffer.byteLength(JSON.stringify(data ?? null)) <= PLUGIN_PUSH_MAX_BYTES,
    {
      code: 'BAD_REQUEST',
      message: `A push cannot exceed ${PLUGIN_PUSH_MAX_BYTES} bytes.`
    }
  );
};

const publishPush = (pluginId: string, userIds: number[], data: unknown) => {
  const payload: TPluginPushEvent = { pluginId, data };

  pubsub.publishFor(userIds, ServerEvents.PLUGIN_PUSH, payload);
};

const pushToPluginClients = (
  pluginId: string,
  userIds: number[],
  data: unknown
) => {
  assertPushSize(data);
  publishPush(pluginId, userIds, data);
};

const pushToAllPluginClients = (pluginId: string, data: unknown) =>
  pushToPluginClients(pluginId, getOnlineUserIds(), data);

const pushToVoiceChannelPluginClients = (
  pluginId: string,
  channelId: number,
  data: unknown
) => {
  const runtime = VoiceRuntime.findById(channelId);
  let userIds: number[] = [];

  if (runtime) {
    const { users } = runtime.getState();

    userIds = users.map(({ userId }) => userId);
  }

  pushToPluginClients(pluginId, userIds, data);
};

const pushToChannelPluginClients = async (
  pluginId: string,
  channelId: number,
  data: unknown
) => {
  assertPushSize(data);

  // a direct message between users is out of a plugin's reach, so it reaches
  // nobody, as if the channel did not exist
  if (!(await canPluginSeeChannel(pluginId, channelId))) return;

  const userIds = await getAffectedOnlineUserIdsForChannel(
    channelId,
    ChannelPermission.VIEW_CHANNEL
  );

  publishPush(pluginId, userIds, data);
};

const pushToPermissionPluginClients = async (
  pluginId: string,
  permission: string,
  data: unknown
) => {
  assertPushSize(data);

  const userIds = await getUserIdsWithPluginPermission(
    getOnlineUserIds(),
    pluginId,
    permission
  );

  publishPush(pluginId, userIds, data);
};

export {
  pushToAllPluginClients,
  pushToChannelPluginClients,
  pushToPermissionPluginClients,
  pushToPluginClients,
  pushToVoiceChannelPluginClients
};
