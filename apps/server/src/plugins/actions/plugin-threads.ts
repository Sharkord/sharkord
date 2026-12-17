import type {
  TPluginThread,
  TPluginThreadDetails,
  TReadAsUserOptions
} from '@sharkord/plugin-sdk';
import type { TMessagesCursor } from '@sharkord/shared';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db';
import { joinMessagesWithRelations } from '../../db/queries/messages';
import {
  getChannelThreadsPage,
  getLatestThreadReply,
  getThreadFollowerIds,
  getThreadParticipantIds,
  getThreadSummaries
} from '../../db/queries/threads';
import { messages } from '../../db/schema';
import { setThreadFollow } from '../../helpers/threads';
import { invariant } from '../../utils/invariant';
import { canPluginSeeChannel } from './plugin-channel-access';

const THREADS_LIMIT = 100;

type TListPluginThreadsOptions = TReadAsUserOptions & {
  channelId: number;
  limit?: number;
  before?: number;
};

const loadParent = async (messageId: number) =>
  db
    .select({
      id: messages.id,
      channelId: messages.channelId,
      parentMessageId: messages.parentMessageId,
      createdAt: messages.createdAt
    })
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1)
    .get();

const resolveThreadCursor = async (
  pluginId: string,
  before: number | undefined,
  userId: number | undefined
): Promise<TMessagesCursor | undefined> => {
  if (before === undefined) return undefined;

  const parent = await loadParent(before);
  const visible =
    !!parent && (await canPluginSeeChannel(pluginId, parent.channelId, userId));
  const latestReply = visible ? await getLatestThreadReply(before) : undefined;

  invariant(latestReply, {
    code: 'NOT_FOUND',
    message: 'Message not found'
  });

  return { createdAt: latestReply.createdAt, id: before };
};

const toPluginThreads = async (
  rows: { parentMessageId: number; lastReplyAt: number }[]
): Promise<TPluginThread[]> => {
  if (rows.length === 0) return [];

  const parentMessageIds = rows.map(({ parentMessageId }) => parentMessageId);
  const parents = await db
    .select()
    .from(messages)
    .where(inArray(messages.id, parentMessageIds));

  const [joined, getThreadSummary] = await Promise.all([
    joinMessagesWithRelations(parents),
    getThreadSummaries(parentMessageIds)
  ]);

  const parentsById = new Map(joined.map((message) => [message.id, message]));

  return rows.flatMap(({ parentMessageId, lastReplyAt }) => {
    const message = parentsById.get(parentMessageId);

    if (!message) return [];

    return [
      {
        message: { ...message, ...getThreadSummary(parentMessageId) },
        lastReplyAt
      }
    ];
  });
};

const listPluginThreads = async (
  pluginId: string,
  {
    channelId,
    limit = THREADS_LIMIT,
    before,
    userId
  }: TListPluginThreadsOptions
): Promise<TPluginThread[]> => {
  if (!(await canPluginSeeChannel(pluginId, channelId, userId))) return [];

  const cursor = await resolveThreadCursor(pluginId, before, userId);
  const safeLimit = Math.min(
    Math.max(Math.trunc(limit) || 1, 1),
    THREADS_LIMIT
  );

  const rows = await getChannelThreadsPage(channelId, cursor, safeLimit);

  return toPluginThreads(rows);
};

const getPluginThread = async (
  pluginId: string,
  parentMessageId: number,
  { userId }: TReadAsUserOptions = {}
): Promise<TPluginThreadDetails | undefined> => {
  const parent = await loadParent(parentMessageId);

  if (!parent || parent.parentMessageId !== null) return undefined;
  if (!(await canPluginSeeChannel(pluginId, parent.channelId, userId))) {
    return undefined;
  }

  const [latestReply, participantIds, followerIds] = await Promise.all([
    getLatestThreadReply(parentMessageId),
    getThreadParticipantIds(parentMessageId),
    getThreadFollowerIds(parentMessageId)
  ]);

  if (!latestReply) return undefined;

  const [thread] = await toPluginThreads([
    { parentMessageId, lastReplyAt: latestReply.createdAt }
  ]);

  if (!thread) return undefined;

  return { ...thread, participantIds, followerIds };
};

const setPluginThreadFollow = async (
  pluginId: string,
  parentMessageId: number,
  userId: number,
  follow: boolean
) => {
  const parent = await loadParent(parentMessageId);
  const visible =
    !!parent && (await canPluginSeeChannel(pluginId, parent.channelId, userId));

  invariant(parent && visible, {
    code: 'NOT_FOUND',
    message: 'Thread not found'
  });

  invariant(parent.parentMessageId === null, {
    code: 'BAD_REQUEST',
    message: 'Only a thread parent can be followed.'
  });

  await setThreadFollow(userId, parent, follow);
};

export { getPluginThread, listPluginThreads, setPluginThreadFollow };
export type { TListPluginThreadsOptions };
