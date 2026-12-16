import type { TPluginMessageSendOptions } from '@sharkord/plugin-sdk';
import { eq } from 'drizzle-orm';
import { pluginManager } from '..';
import { db } from '../../db';
import { users } from '../../db/schema';
import { getOrCreatePluginDirectMessage } from '../../helpers/plugin-direct-messages';
import { invariant } from '../../utils/invariant';
import { createPluginMessage } from './create-plugin-message';

const sendPluginDirectMessage = async (
  pluginId: string,
  userId: number,
  content: string,
  options: TPluginMessageSendOptions = {}
): Promise<{ channelId: number; messageId: number }> => {
  invariant(pluginManager.acceptsDirectMessages(pluginId), {
    code: 'FORBIDDEN',
    message: 'Register ctx.dms.onMessage before sending direct messages.'
  });

  const user = await db
    .select({ banned: users.banned })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .get();

  invariant(user && !user.banned, {
    code: 'NOT_FOUND',
    message: 'User not found'
  });

  const channelId = await getOrCreatePluginDirectMessage(
    userId,
    pluginId,
    false
  );

  const { messageId } = await createPluginMessage({
    ...options,
    pluginId,
    channelId,
    content
  });

  return { channelId, messageId };
};

export { sendPluginDirectMessage };
