import { eq, inArray } from 'drizzle-orm';
import { pluginManager } from '..';
import { db } from '../../db';
import { deleteMessage, deleteMessages } from '../../db/mutations/messages';
import { channels, directMessages, messages } from '../../db/schema';
import { invariant } from '../../utils/invariant';
import { loadPluginVisibleMessage } from './plugin-channel-access';

const DELETE_MANY_MAX_MESSAGES = 100;

type TDeletePluginMessageOptions = {
  pluginId: string;
  messageId: number;
};

const assertPluginEnabled = (pluginId: string) => {
  invariant(pluginManager.isEnabled(pluginId), {
    code: 'FORBIDDEN',
    message: 'Plugin is not enabled.'
  });
};

const deletePluginMessage = async (
  options: TDeletePluginMessageOptions
): Promise<void> => {
  const { pluginId, messageId } = options;

  assertPluginEnabled(pluginId);

  const { channelId, parentMessageId } = await loadPluginVisibleMessage(
    pluginId,
    messageId
  );

  await deleteMessage({ id: messageId, channelId, parentMessageId });
};

const deletePluginMessages = async (
  pluginId: string,
  messageIds: number[]
): Promise<void> => {
  assertPluginEnabled(pluginId);

  const ids = [...new Set(messageIds)];

  invariant(ids.length > 0 && ids.length <= DELETE_MANY_MAX_MESSAGES, {
    code: 'BAD_REQUEST',
    message: `You can only delete up to ${DELETE_MANY_MAX_MESSAGES} messages at a time.`
  });

  const rows = await db
    .select({
      id: messages.id,
      channelId: messages.channelId,
      parentMessageId: messages.parentMessageId,
      isDm: channels.isDm,
      dmPluginId: directMessages.pluginId
    })
    .from(messages)
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .leftJoin(directMessages, eq(directMessages.channelId, messages.channelId))
    .where(inArray(messages.id, ids));

  const visible = rows.every(
    ({ isDm, dmPluginId }) => !isDm || dmPluginId === pluginId
  );

  invariant(rows.length === ids.length && visible, {
    code: 'NOT_FOUND',
    message: 'Message not found'
  });

  await deleteMessages(
    rows.map(({ id, channelId, parentMessageId }) => ({
      id,
      channelId,
      parentMessageId
    }))
  );
};

export { deletePluginMessage, deletePluginMessages };
