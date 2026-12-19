import { eq } from 'drizzle-orm';
import { pluginManager } from '..';
import { db } from '../../db';
import { getSettings } from '../../db/queries/server';
import { users } from '../../db/schema';
import { invariant } from '../../utils/invariant';

const assertPluginCanMessageUser = async (pluginId: string, userId: number) => {
  invariant(pluginManager.acceptsDirectMessages(pluginId), {
    code: 'FORBIDDEN',
    message: 'Register ctx.dms.onMessage before sending direct messages.'
  });

  const [settings, user] = await Promise.all([
    getSettings(),
    db
      .select({ banned: users.banned })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .get()
  ]);

  invariant(settings.directMessagesEnabled, {
    code: 'FORBIDDEN',
    message: 'Direct messages are disabled on this server'
  });

  invariant(user && !user.banned, {
    code: 'NOT_FOUND',
    message: 'User not found'
  });
};

export { assertPluginCanMessageUser };
