import type { TPluginConversation } from '@sharkord/shared';
import { getPluginConversations } from '../../db/queries/dms';
import { invariant } from '../../utils/invariant';

const CONVERSATIONS_LIMIT = 100;

type TListPluginConversationsOptions = {
  limit?: number;
  after?: number;
};

const listPluginConversations = async (
  pluginId: string,
  { limit = CONVERSATIONS_LIMIT, after }: TListPluginConversationsOptions = {}
): Promise<TPluginConversation[]> => {
  invariant(
    Number.isInteger(limit) && limit > 0 && limit <= CONVERSATIONS_LIMIT,
    {
      code: 'BAD_REQUEST',
      message: `You can only request up to ${CONVERSATIONS_LIMIT} conversations at a time.`
    }
  );

  return getPluginConversations(pluginId, { limit, after });
};

const getPluginConversationWith = async (
  pluginId: string,
  userId: number
): Promise<TPluginConversation | undefined> => {
  const [conversation] = await getPluginConversations(pluginId, {
    limit: 1,
    userId
  });

  return conversation;
};

export { getPluginConversationWith, listPluginConversations };
