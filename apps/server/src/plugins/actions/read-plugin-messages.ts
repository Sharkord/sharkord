import type {
  TListMessagesOptions,
  TReadAsUserOptions,
  TSearchPluginMessagesOptions
} from '@sharkord/plugin-sdk';
import {
  DEFAULT_MESSAGES_LIMIT,
  type TJoinedMessage,
  type TMessagesCursor
} from '@sharkord/shared';
import { and, asc, desc, eq, exists, notExists, type SQL } from 'drizzle-orm';
import { db } from '../../db';
import {
  getMessage,
  joinMessagesWithRelations,
  newerThanCursor,
  olderThanCursor
} from '../../db/queries/messages';
import {
  normalizeSearchText,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
} from '../../db/queries/search-messages';
import { channels, messageFiles, messages } from '../../db/schema';
import { invariant } from '../../utils/invariant';
import {
  canPluginSeeChannel,
  getUserVisibleChannelIds
} from './plugin-channel-access';

const SEARCH_RESULTS_LIMIT = 25;

const resolveMessageCursor = async (
  pluginId: string,
  messageId: number | undefined,
  userId?: number,
  channelId?: number
): Promise<TMessagesCursor | undefined> => {
  if (messageId === undefined) return undefined;

  const message = await db
    .select({
      id: messages.id,
      createdAt: messages.createdAt,
      channelId: messages.channelId
    })
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1)
    .get();

  const visible =
    !!message &&
    (channelId === undefined || message.channelId === channelId) &&
    (await canPluginSeeChannel(pluginId, message.channelId, userId));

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
    after,
    parentMessageId,
    authorId,
    pluginAuthorId,
    pinned,
    hasFiles,
    userId
  }: TListMessagesOptions
): Promise<TJoinedMessage[]> => {
  invariant(before === undefined || after === undefined, {
    code: 'BAD_REQUEST',
    message: 'Page with before or after, not both.'
  });

  if (!(await canPluginSeeChannel(pluginId, channelId, userId))) return [];

  const [beforeCursor, afterCursor] = await Promise.all([
    resolveMessageCursor(pluginId, before, userId, channelId),
    resolveMessageCursor(pluginId, after, userId, channelId)
  ]);
  const safeLimit = Math.min(
    Math.max(Math.trunc(limit) || 1, 1),
    DEFAULT_MESSAGES_LIMIT
  );

  const withFiles = db
    .select({ messageId: messageFiles.messageId })
    .from(messageFiles)
    .where(eq(messageFiles.messageId, messages.id));

  const conditions: (SQL | undefined)[] = [eq(messages.channelId, channelId)];

  if (parentMessageId !== undefined) {
    conditions.push(eq(messages.parentMessageId, parentMessageId));
  }

  if (authorId !== undefined) {
    conditions.push(eq(messages.userId, authorId));
  }

  if (pluginAuthorId !== undefined) {
    conditions.push(eq(messages.pluginId, pluginAuthorId));
  }

  if (pinned !== undefined) {
    conditions.push(eq(messages.pinned, pinned));
  }

  if (hasFiles !== undefined) {
    conditions.push(hasFiles ? exists(withFiles) : notExists(withFiles));
  }

  if (beforeCursor) {
    conditions.push(olderThanCursor(beforeCursor));
  }

  if (afterCursor) {
    conditions.push(newerThanCursor(afterCursor));
  }

  const order = afterCursor
    ? [asc(messages.createdAt), asc(messages.id)]
    : [desc(messages.createdAt), desc(messages.id)];

  const rows = await db
    .select()
    .from(messages)
    .where(and(...conditions))
    .orderBy(...order)
    .limit(safeLimit);

  return joinMessagesWithRelations(rows);
};

const getPluginMessage = async (
  pluginId: string,
  messageId: number,
  { userId }: TReadAsUserOptions = {}
): Promise<TJoinedMessage | undefined> => {
  const message = await getMessage(messageId);

  if (!message) return undefined;

  const visible = await canPluginSeeChannel(
    pluginId,
    message.channelId,
    userId
  );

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
    const userChannelIds = await getUserVisibleChannelIds(userId);

    if (!userChannelIds) return empty;

    searchable = searchable.filter(({ id }) => userChannelIds.has(id));
  }

  if (searchable.length === 0) return empty;

  const cursor = await resolveMessageCursor(pluginId, before, userId);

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
