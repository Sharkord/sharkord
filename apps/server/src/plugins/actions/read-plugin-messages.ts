import { DEFAULT_MESSAGES_LIMIT, type TJoinedMessage } from '@sharkord/shared';
import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../../db';
import {
  getMessage,
  joinMessagesWithRelations
} from '../../db/queries/messages';
import {
  normalizeSearchText,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
} from '../../db/queries/search-messages';
import { channels, messages } from '../../db/schema';
import { invariant } from '../../utils/invariant';
import { canPluginSeeChannel } from './plugin-channel-access';

const SEARCH_RESULTS_LIMIT = 25;

type TSearchPluginMessagesOptions = {
  channelId?: number;
  limit?: number;
  before?: number;
};

type TListPluginMessagesOptions = {
  channelId: number;
  limit?: number;
  before?: number;
  parentMessageId?: number;
};

const listPluginMessages = async (
  pluginId: string,
  {
    channelId,
    limit = DEFAULT_MESSAGES_LIMIT,
    before,
    parentMessageId
  }: TListPluginMessagesOptions
): Promise<TJoinedMessage[]> => {
  if (!(await canPluginSeeChannel(pluginId, channelId))) return [];

  const safeLimit = Math.min(
    Math.max(Math.trunc(limit) || 1, 1),
    DEFAULT_MESSAGES_LIMIT
  );

  const conditions = [eq(messages.channelId, channelId)];

  if (parentMessageId !== undefined) {
    conditions.push(eq(messages.parentMessageId, parentMessageId));
  }

  if (before !== undefined) {
    conditions.push(lt(messages.createdAt, before));
  }

  const rows = await db
    .select()
    .from(messages)
    .where(and(...conditions))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(safeLimit);

  return joinMessagesWithRelations(rows);
};

const getPluginMessage = async (
  pluginId: string,
  messageId: number
): Promise<TJoinedMessage | undefined> => {
  const message = await getMessage(messageId);

  if (!message) return undefined;

  const visible = await canPluginSeeChannel(pluginId, message.channelId);

  return visible ? message : undefined;
};

const searchPluginMessages = async (
  query: string,
  {
    channelId,
    limit = SEARCH_RESULTS_LIMIT,
    before
  }: TSearchPluginMessagesOptions = {}
): Promise<TJoinedMessage[]> => {
  const normalizedQuery = normalizeSearchText(query);

  invariant(
    normalizedQuery.length >= SEARCH_QUERY_MIN_LENGTH &&
      normalizedQuery.length <= SEARCH_QUERY_MAX_LENGTH,
    {
      code: 'BAD_REQUEST',
      message: `A search needs between ${SEARCH_QUERY_MIN_LENGTH} and ${SEARCH_QUERY_MAX_LENGTH} characters.`
    }
  );

  const conditions = [eq(channels.isDm, false)];

  if (channelId !== undefined) {
    conditions.push(eq(channels.id, channelId));
  }

  const searchable = await db
    .select({ id: channels.id })
    .from(channels)
    .where(and(...conditions));

  if (searchable.length === 0) return [];

  const safeLimit = Math.min(
    Math.max(Math.trunc(limit) || 1, 1),
    SEARCH_RESULTS_LIMIT
  );

  const { matches } = await searchMessages({
    query: normalizedQuery,
    channelIds: searchable.map(({ id }) => id),
    limit: safeLimit,
    before
  });

  return joinMessagesWithRelations(matches.map(({ message }) => message));
};

export { getPluginMessage, listPluginMessages, searchPluginMessages };
export type { TListPluginMessagesOptions, TSearchPluginMessagesOptions };
