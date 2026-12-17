import { ChannelPermission } from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { channelUserCan, getChannelsForUser } from '../../db/queries/channels';
import {
  getDirectMessagePluginId,
  isDirectMessageChannel
} from '../../db/queries/dms';
import { users } from '../../db/schema';
import { loadMessage } from '../../helpers/load-message-for-write';
import { invariant } from '../../utils/invariant';

const isActiveUser = async (userId: number) => {
  const user = await db
    .select({ banned: users.banned })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .get();

  return !!user && !user.banned;
};

const getUserVisibleChannelIds = async (
  userId: number
): Promise<Set<number> | null> => {
  if (!(await isActiveUser(userId))) return null;

  const userChannels = await getChannelsForUser(userId);

  return new Set(userChannels.map(({ id }) => id));
};

const canUserSeeChannel = async (userId: number, channelId: number) => {
  if (!(await isActiveUser(userId))) return false;

  return channelUserCan(channelId, userId, ChannelPermission.VIEW_CHANNEL);
};

const canPluginSeeChannel = async (
  pluginId: string,
  channelId: number,
  userId?: number
) => {
  const [isDm, dmPluginId] = await Promise.all([
    isDirectMessageChannel(channelId),
    getDirectMessagePluginId(channelId)
  ]);

  if (isDm && dmPluginId !== pluginId) return false;
  if (userId === undefined) return true;

  return canUserSeeChannel(userId, channelId);
};

const loadPluginVisibleMessage = async (
  pluginId: string,
  messageId: number
) => {
  const message = await loadMessage(messageId);
  const visible = await canPluginSeeChannel(pluginId, message.channelId);

  invariant(visible, {
    code: 'NOT_FOUND',
    message: 'Message not found'
  });

  return message;
};

export {
  canPluginSeeChannel,
  canUserSeeChannel,
  getUserVisibleChannelIds,
  loadPluginVisibleMessage
};
