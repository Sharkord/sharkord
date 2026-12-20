import { ChannelType, ServerEvents } from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import {
  publishChannelPermissions,
  publishDirectMessageConversation
} from '../db/publishers';
import { getPluginDirectMessage } from '../db/queries/dms';
import { getSettings } from '../db/queries/server';
import { channels, directMessages } from '../db/schema';
import { invariant } from '../utils/invariant';
import { pubsub } from '../utils/pubsub';

const getOrCreatePluginDirectMessage = async (
  userId: number,
  pluginId: string,
  open: boolean
): Promise<number> => {
  const settings = await getSettings();

  invariant(settings.directMessagesEnabled, {
    code: 'FORBIDDEN',
    message: 'Direct messages are disabled on this server'
  });

  const existing = await getPluginDirectMessage(userId, pluginId);

  if (existing) {
    if (open && existing.userOneClosedAt !== null) {
      await db
        .update(directMessages)
        .set({ userOneClosedAt: null })
        .where(eq(directMessages.channelId, existing.channelId));

      await publishDirectMessageConversation(userId, existing.channelId);
    }

    return existing.channelId;
  }

  const createdAt = Date.now() - 1;

  let channel;

  try {
    channel = db.transaction((tx) => {
      const created = tx
        .insert(channels)
        .values({
          type: ChannelType.VOICE,
          name: `DM - ${userId}:${pluginId}`,
          topic: null,
          private: true,
          isDm: true,
          position: 0,
          categoryId: null,
          createdAt
        })
        .returning()
        .get();

      tx.insert(directMessages)
        .values({
          channelId: created.id,
          userOneId: userId,
          pluginId,
          userOneClosedAt: open ? null : createdAt,
          createdAt
        })
        .run();

      return created;
    });
  } catch (error) {
    const raced = await getPluginDirectMessage(userId, pluginId);

    if (!raced) throw error;

    return raced.channelId;
  }

  pubsub.publishFor(userId, ServerEvents.CHANNEL_CREATE, channel);

  await publishDirectMessageConversation(userId, channel.id);
  await publishChannelPermissions([userId]);

  return channel.id;
};

export { getOrCreatePluginDirectMessage };
