import type { TDirectMessageConversation } from '@sharkord/shared';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, gt, inArray, max, or } from 'drizzle-orm';
import { db } from '..';
import { channels, directMessages, messages } from '../schema';
import { getSettings } from './server';

const normalizePair = (a: number, b: number): [number, number] =>
  a < b ? [a, b] : [b, a];

const getClosedAtKey = (
  dm: { userOneId: number },
  userId: number
): 'userOneClosedAt' | 'userTwoClosedAt' =>
  dm.userOneId === userId ? 'userOneClosedAt' : 'userTwoClosedAt';

// returns the DM channel between the two users
const getDirectMessageChannel = async (
  userOneId: number,
  userTwoId: number
) => {
  const [a, b] = normalizePair(userOneId, userTwoId);

  return db
    .select()
    .from(directMessages)
    .where(
      and(eq(directMessages.userOneId, a), eq(directMessages.userTwoId, b))
    )
    .limit(1)
    .get();
};

// returns all DM channel IDs the user is a participant in
const getDirectMessageChannelIdsForUser = async (
  userId: number
): Promise<number[]> => {
  const rows = await db
    .select({
      channelId: directMessages.channelId
    })
    .from(directMessages)
    .where(
      or(
        eq(directMessages.userOneId, userId),
        eq(directMessages.userTwoId, userId)
      )
    );

  return rows.map((row) => row.channelId);
};

// returns all DM channels the user is a participant in along with metadata
// channelId narrows it to one conversation, for the routes that change one
const getDirectMessageConversations = async (
  userId: number,
  channelId?: number
): Promise<TDirectMessageConversation[]> => {
  const rows = await db
    .select()
    .from(directMessages)
    .where(
      and(
        or(
          eq(directMessages.userOneId, userId),
          eq(directMessages.userTwoId, userId)
        ),
        channelId === undefined
          ? undefined
          : eq(directMessages.channelId, channelId)
      )
    );

  if (rows.length === 0) {
    return [];
  }

  const channelIds = rows.map((row) => row.channelId);

  const lastMessageRows = await db
    .select({
      channelId: messages.channelId,
      lastMessageAt: max(messages.createdAt)
    })
    .from(messages)
    .where(inArray(messages.channelId, channelIds))
    .groupBy(messages.channelId);

  const lastMessageMap = new Map<number, number>();

  for (const row of lastMessageRows) {
    lastMessageMap.set(row.channelId, row.lastMessageAt ?? 0);
  }

  const conversations = rows.map((row) => {
    const otherUserId =
      row.userOneId === userId ? row.userTwoId : row.userOneId;
    const lastMessageAt = lastMessageMap.get(row.channelId) ?? row.createdAt;

    return {
      channelId: row.channelId,
      userId: otherUserId,
      pluginId: row.pluginId,
      lastMessageAt,
      closedAt: row[getClosedAtKey(row, userId)]
    };
  });

  conversations.sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  return conversations;
};

// checks if a channel is a DM channel by looking for it in the directMessages table
const isDirectMessageChannel = async (channelId: number): Promise<boolean> => {
  const channel = await db
    .select({ isDm: channels.isDm })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
    .get();

  return !!channel?.isDm;
};

// checks if the user is a participant in the DM channel by looking for a matching row in the directMessages table
const isUserDmParticipant = async (
  channelId: number,
  userId: number
): Promise<boolean> => {
  const dm = await db
    .select({ channelId: directMessages.channelId })
    .from(directMessages)
    .where(
      and(
        eq(directMessages.channelId, channelId),
        or(
          eq(directMessages.userOneId, userId),
          eq(directMessages.userTwoId, userId)
        )
      )
    )
    .limit(1)
    .get();

  return !!dm;
};

// checks if the channel is a DM channel, and if so that direct messages are on
// and the user is a participant. returns whether it was a DM so the caller does
// not have to ask the same question again
const assertDmChannel = async (
  channelId: number,
  userId: number
): Promise<boolean> => {
  const isDm = await isDirectMessageChannel(channelId);

  if (!isDm) return false;

  const settings = await getSettings();

  if (!settings.directMessagesEnabled) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Direct messages are disabled on this server'
    });
  }

  const isParticipant = await isUserDmParticipant(channelId, userId);

  if (!isParticipant) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'You are not a participant in this DM channel'
    });
  }

  return true;
};

const getDirectMessageChannelParticipantIds = async (
  channelId: number
): Promise<number[]> => {
  const dm = await db
    .select({
      userOneId: directMessages.userOneId,
      userTwoId: directMessages.userTwoId
    })
    .from(directMessages)
    .where(eq(directMessages.channelId, channelId))
    .limit(1)
    .get();

  if (!dm) return [];
  if (dm.userTwoId === null) return [dm.userOneId];

  return [dm.userOneId, dm.userTwoId];
};

const getPluginDirectMessage = async (userId: number, pluginId: string) =>
  db
    .select()
    .from(directMessages)
    .where(
      and(
        eq(directMessages.userOneId, userId),
        eq(directMessages.pluginId, pluginId)
      )
    )
    .limit(1)
    .get();

const getDirectMessagePluginId = async (
  channelId: number
): Promise<string | null> => {
  const dm = await db
    .select({ pluginId: directMessages.pluginId })
    .from(directMessages)
    .where(eq(directMessages.channelId, channelId))
    .limit(1)
    .get();

  return dm?.pluginId ?? null;
};

const getPluginConversation = async (channelId: number) => {
  const dm = await db
    .select({
      pluginId: directMessages.pluginId,
      userId: directMessages.userOneId
    })
    .from(directMessages)
    .where(eq(directMessages.channelId, channelId))
    .limit(1)
    .get();

  if (!dm?.pluginId) return undefined;

  return { pluginId: dm.pluginId, userId: dm.userId };
};

type TPluginConversationsOptions = {
  limit: number;
  after?: number;
  userId?: number;
};

const getPluginConversations = async (
  pluginId: string,
  { limit, after, userId }: TPluginConversationsOptions
) => {
  const rows = await db
    .select({
      userId: directMessages.userOneId,
      channelId: directMessages.channelId,
      createdAt: directMessages.createdAt
    })
    .from(directMessages)
    .where(
      and(
        eq(directMessages.pluginId, pluginId),
        after !== undefined ? gt(directMessages.channelId, after) : undefined,
        userId !== undefined ? eq(directMessages.userOneId, userId) : undefined
      )
    )
    .orderBy(asc(directMessages.channelId))
    .limit(limit);

  if (rows.length === 0) return [];

  const lastMessages = await db
    .select({
      channelId: messages.channelId,
      lastMessageAt: max(messages.createdAt)
    })
    .from(messages)
    .where(
      inArray(
        messages.channelId,
        rows.map(({ channelId }) => channelId)
      )
    )
    .groupBy(messages.channelId);

  const lastMessageAtByChannel = new Map(
    lastMessages.map(({ channelId, lastMessageAt }) => [
      channelId,
      lastMessageAt
    ])
  );

  return rows.map((row) => ({
    ...row,
    lastMessageAt: lastMessageAtByChannel.get(row.channelId) ?? null
  }));
};

export {
  assertDmChannel,
  getClosedAtKey,
  getDirectMessageChannel,
  getDirectMessageChannelIdsForUser,
  getDirectMessageChannelParticipantIds,
  getDirectMessageConversations,
  getDirectMessagePluginId,
  getPluginConversation,
  getPluginConversations,
  getPluginDirectMessage,
  isDirectMessageChannel,
  isUserDmParticipant,
  normalizePair
};
