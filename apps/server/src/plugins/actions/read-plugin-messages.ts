import type { TSearchPluginMessagesOptions } from '@sharkord/plugin-sdk';
import {
  DEFAULT_MESSAGES_LIMIT,
  type TJoinedMessage,
  type TMessagesCursor
} from '@sharkord/shared';
import { and, desc, eq, type SQL } from 'drizzle-orm';
import { db } from '../../db';
import { getChannelsForUser } from '../../db/queries/channels';
import {
  getMessage,
  joinMessagesWithRelations,
  olderThanCursor
} from '../../db/queries/messages';
import {
  normalizeSearchText,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
} from '../../db/queries/search-messages';
import { channels, messages, users } from '../../db/schema';
import { invariant } from '../../utils/invariant';
import { canPluginSeeChannel } from './plugin-channel-access';

const SEARCH_RESULTS_LIMIT = 25;

type TListPluginMessagesOptions = {
  channelId: number;
  limit?: number;
  before?: number;
  parentMessageId?: number;
};

const resolveBeforeCursor = async (
  pluginId: string,
  before: number | undefined
): Promise<TMessagesCursor | undefined> => {
  if (before === undefined) return undefined;

  const message = await db
    .select({
      id: messages.id,
      createdAt: messages.createdAt,
      channelId: messages.channelId
    })
    .from(messages)
    .where(eq(messages.id, before))
    .limit(1)
    .get();

  const visible =
    !!message && (await canPluginSeeChannel(pluginId, message.channelId));

  invariant(message && visible, {
    code: 'NOT_FOUND',
    message: 'Message not found'
  });

  return { createdAt: message.createdAt, id: message.id };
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

  const cursor = await resolveBeforeCursor(pluginId, before);
  const safeLimit = Math.min(
    Math.max(Math.trunc(limit) || 1, 1),
    DEFAULT_MESSAGES_LIMIT
  );

  const conditions: (SQL | undefined)[] = [eq(messages.channelId, channelId)];

  if (parentMessageId !== undefined) {
    conditions.push(eq(messages.parentMessageId, parentMessageId));
  }

  if (cursor) {
    conditions.push(olderThanCursor(cursor));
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
  pluginId: string,
  query: string,
  {
    channelId,
    userId,
    limit = SEARCH_RESULTS_LIMIT,
    before
  }: TSearchPluginMessagesOptions = {}
) => {
  const empty = { messages: [], truncated: false, nextBefore: undefined };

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

  let searchable = await db
    .select({ id: channels.id })
    .from(channels)
    .where(and(...conditions));

  if (userId !== undefined) {
    const user = await db
      .select({ banned: users.banned })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .get();

    if (!user || user.banned) return empty;

    const userChannels = await getChannelsForUser(userId);
    const userChannelIds = new Set(userChannels.map(({ id }) => id));

    searchable = searchable.filter(({ id }) => userChannelIds.has(id));
  }

  if (searchable.length === 0) return empty;

  const cursor = await resolveBeforeCursor(pluginId, before);

  const safeLimit = Math.min(
    Math.max(Math.trunc(limit) || 1, 1),
    SEARCH_RESULTS_LIMIT
  );

  const { matches, truncated, nextBefore } = await searchMessages({
    query: normalizedQuery,
    channelIds: searchable.map(({ id }) => id),
    limit: safeLimit,
    before: cursor
  });

  const results = await joinMessagesWithRelations(
    matches.map(({ message }) => message)
  );

  return { messages: results, truncated, nextBefore };
};

export { getPluginMessage, listPluginMessages, searchPluginMessages };
export type { TListPluginMessagesOptions };
