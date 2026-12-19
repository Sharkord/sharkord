import { getMentions, ServerEvents } from '@sharkord/shared';
import { and, eq, gt, inArray, lt, ne, or, type SQL } from 'drizzle-orm';
import { db } from '../db';
import { publishThreadFollowers } from '../db/publishers';
import { getFollowedThread, getLatestThreadReply } from '../db/queries/threads';
import { messages, threadFollowers, userRoles, users } from '../db/schema';
import { eventBus } from '../plugins/event-bus';
import { invariant } from '../utils/invariant';
import { pubsub } from '../utils/pubsub';
import type { Context } from '../utils/trpc';
import { assertChannelAccess } from './assert-channel-access';

type TThreadReply = {
  id: number;
  parentMessageId: number;
  channelId: number;
  userId: number | null;
  pluginId: string | null;
  content: string | null;
  createdAt: number;
};

const getExistingUserIds = async (userIds: number[]) => {
  if (userIds.length === 0) return [];

  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.id, userIds));

  return rows.map(({ id }) => id);
};

const loadThreadParent = async (ctx: Context, parentMessageId: number) => {
  const parentMessage = await db
    .select({
      id: messages.id,
      channelId: messages.channelId,
      parentMessageId: messages.parentMessageId,
      createdAt: messages.createdAt
    })
    .from(messages)
    .where(eq(messages.id, parentMessageId))
    .limit(1)
    .get();

  invariant(parentMessage, {
    code: 'NOT_FOUND',
    message: 'Parent message not found'
  });

  await assertChannelAccess(ctx, parentMessage.channelId);

  invariant(!parentMessage.parentMessageId, {
    code: 'BAD_REQUEST',
    message: 'Cannot get thread for a reply message'
  });

  return parentMessage;
};

const followThreadOnReply = async (reply: TThreadReply) => {
  const mentions = getMentions(reply.content);

  const [parentMessage, earlierReply, mentionedUserIds] = await Promise.all([
    db
      .select({ userId: messages.userId })
      .from(messages)
      .where(eq(messages.id, reply.parentMessageId))
      .limit(1)
      .get(),
    db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.parentMessageId, reply.parentMessageId),
          lt(messages.id, reply.id)
        )
      )
      .limit(1)
      .get(),
    getExistingUserIds(mentions.userIds)
  ]);

  const pulledInUserIds = new Set(mentionedUserIds);

  // only the first reply pulls in the parent's author, otherwise every later reply would
  // follow them again after they unfollowed
  if (parentMessage?.userId && !earlierReply) {
    pulledInUserIds.add(parentMessage.userId);
  }

  if (reply.userId) {
    pulledInUserIds.delete(reply.userId);
  }

  const mentionedFollowers: SQL[] = [];

  if (mentionedUserIds.length > 0) {
    mentionedFollowers.push(inArray(threadFollowers.userId, mentionedUserIds));
  }

  if (mentions.roleIds.length > 0) {
    mentionedFollowers.push(
      inArray(
        threadFollowers.userId,
        db
          .select({ userId: userRoles.userId })
          .from(userRoles)
          .where(inArray(userRoles.roleId, mentions.roleIds))
      )
    );
  }

  const now = Date.now();
  const newFollowerIds: number[] = [];

  db.transaction((tx) => {
    tx.update(threadFollowers)
      .set({ lastReplyAt: reply.createdAt })
      .where(eq(threadFollowers.parentMessageId, reply.parentMessageId))
      .run();

    if (pulledInUserIds.size > 0) {
      const inserted = tx
        .insert(threadFollowers)
        .values(
          [...pulledInUserIds].map((userId) => ({
            userId,
            parentMessageId: reply.parentMessageId,
            // ids only grow, so this marks everything before the reply that pulled them in
            // as read, and only the reply itself as unread
            lastReadMessageId: reply.id - 1,
            lastReplyAt: reply.createdAt,
            createdAt: now
          }))
        )
        .onConflictDoNothing()
        .returning({ userId: threadFollowers.userId })
        .all();

      newFollowerIds.push(...inserted.map(({ userId }) => userId));
    }

    if (reply.userId) {
      const inserted = tx
        .insert(threadFollowers)
        .values({
          userId: reply.userId,
          parentMessageId: reply.parentMessageId,
          lastReadMessageId: reply.id,
          lastReplyAt: reply.createdAt,
          createdAt: now
        })
        .onConflictDoNothing()
        .returning({ userId: threadFollowers.userId })
        .get();

      if (inserted) {
        newFollowerIds.push(inserted.userId);
      } else {
        tx.update(threadFollowers)
          .set({ lastReadMessageId: reply.id, hasUnreadMention: false })
          .where(
            and(
              eq(threadFollowers.userId, reply.userId),
              eq(threadFollowers.parentMessageId, reply.parentMessageId)
            )
          )
          .run();
      }
    }

    // after the inserts, so the users this reply pulled in are flagged too
    if (mentionedFollowers.length > 0) {
      tx.update(threadFollowers)
        .set({ hasUnreadMention: true })
        .where(
          and(
            eq(threadFollowers.parentMessageId, reply.parentMessageId),
            reply.userId ? ne(threadFollowers.userId, reply.userId) : undefined,
            or(...mentionedFollowers)
          )
        )
        .run();
    }
  });

  await publishThreadFollowers(reply.parentMessageId, reply.channelId);

  if (!earlierReply) {
    eventBus.emit('thread:created', {
      parentMessageId: reply.parentMessageId,
      channelId: reply.channelId,
      replyId: reply.id,
      userId: reply.userId,
      pluginId: reply.pluginId
    });
  }

  for (const userId of newFollowerIds) {
    eventBus.emit('thread:followed', {
      parentMessageId: reply.parentMessageId,
      channelId: reply.channelId,
      userId
    });
  }
};

type TThreadParent = {
  id: number;
  channelId: number;
  createdAt: number;
};

const setThreadFollow = async (
  userId: number,
  parentMessage: TThreadParent,
  follow: boolean
) => {
  const { id: parentMessageId, channelId } = parentMessage;
  let changed = false;

  if (follow) {
    const latestReply = await getLatestThreadReply(parentMessageId);
    const lastReadMessageId = latestReply?.id ?? null;
    const lastReplyAt = latestReply?.createdAt ?? parentMessage.createdAt;

    changed = db.transaction((tx) => {
      const inserted = tx
        .insert(threadFollowers)
        .values({
          userId,
          parentMessageId,
          lastReadMessageId,
          lastReplyAt,
          createdAt: Date.now()
        })
        .onConflictDoNothing()
        .returning({ userId: threadFollowers.userId })
        .get();

      if (inserted) return true;

      tx.update(threadFollowers)
        .set({ lastReadMessageId, hasUnreadMention: false })
        .where(
          and(
            eq(threadFollowers.userId, userId),
            eq(threadFollowers.parentMessageId, parentMessageId)
          )
        )
        .run();

      return false;
    });
  } else {
    const deleted = await db
      .delete(threadFollowers)
      .where(
        and(
          eq(threadFollowers.userId, userId),
          eq(threadFollowers.parentMessageId, parentMessageId)
        )
      )
      .returning({ userId: threadFollowers.userId })
      .get();

    changed = !!deleted;
  }

  let thread = null;

  if (follow) {
    thread = await getFollowedThread(userId, parentMessageId);
  }

  pubsub.publishFor(userId, ServerEvents.THREAD_FOLLOW_UPDATE, {
    parentMessageId,
    channelId,
    unreadCount: 0,
    hasUnreadMention: false,
    thread
  });

  if (!changed) return;

  eventBus.emit(follow ? 'thread:followed' : 'thread:unfollowed', {
    parentMessageId,
    channelId,
    userId
  });
};

type TThreadRef = {
  parentMessageId: number;
  channelId: number;
};

const refreshThreadFollowers = async (threads: TThreadRef[]) => {
  if (threads.length === 0) return;

  const parentMessageIds = threads.map(
    ({ parentMessageId }) => parentMessageId
  );

  db.transaction((tx) => {
    const followers = tx
      .select({
        userId: threadFollowers.userId,
        parentMessageId: threadFollowers.parentMessageId,
        lastReadMessageId: threadFollowers.lastReadMessageId
      })
      .from(threadFollowers)
      .where(inArray(threadFollowers.parentMessageId, parentMessageIds))
      .all();

    if (followers.length === 0) return;

    const oldestReadMessageId = Math.min(
      ...followers.map(({ lastReadMessageId }) => lastReadMessageId ?? 0)
    );

    const unreadReplies = tx
      .select({
        id: messages.id,
        parentMessageId: messages.parentMessageId,
        userId: messages.userId,
        content: messages.content
      })
      .from(messages)
      .where(
        and(
          inArray(messages.parentMessageId, parentMessageIds),
          gt(messages.id, oldestReadMessageId)
        )
      )
      .all();

    const mentioningReplies = [];

    for (const reply of unreadReplies) {
      const { userIds, roleIds } = getMentions(reply.content);

      if (userIds.length > 0 || roleIds.length > 0) {
        mentioningReplies.push({
          id: reply.id,
          parentMessageId: reply.parentMessageId,
          userId: reply.userId,
          userIds,
          roleIds
        });
      }
    }

    const mentionedFollowers: (SQL | undefined)[] = [];

    if (mentioningReplies.length > 0) {
      const followerRoles = tx
        .select({ userId: userRoles.userId, roleId: userRoles.roleId })
        .from(userRoles)
        .where(
          inArray(
            userRoles.userId,
            followers.map(({ userId }) => userId)
          )
        )
        .all();

      const followerRoleKeys = new Set(
        followerRoles.map(({ userId, roleId }) => `${userId}:${roleId}`)
      );

      for (const { userId, parentMessageId, lastReadMessageId } of followers) {
        const isMentioned = mentioningReplies.some(
          (reply) =>
            reply.parentMessageId === parentMessageId &&
            reply.id > (lastReadMessageId ?? 0) &&
            reply.userId !== userId &&
            (reply.userIds.includes(userId) ||
              reply.roleIds.some((roleId) =>
                followerRoleKeys.has(`${userId}:${roleId}`)
              ))
        );

        if (isMentioned) {
          mentionedFollowers.push(
            and(
              eq(threadFollowers.userId, userId),
              eq(threadFollowers.parentMessageId, parentMessageId)
            )
          );
        }
      }
    }

    tx.update(threadFollowers)
      .set({ hasUnreadMention: false })
      .where(inArray(threadFollowers.parentMessageId, parentMessageIds))
      .run();

    if (mentionedFollowers.length > 0) {
      tx.update(threadFollowers)
        .set({ hasUnreadMention: true })
        .where(or(...mentionedFollowers))
        .run();
    }
  });

  await Promise.all(
    threads.map(({ parentMessageId, channelId }) =>
      publishThreadFollowers(parentMessageId, channelId)
    )
  );
};

const followThreadOnEdit = async (
  reply: Omit<TThreadReply, 'createdAt' | 'pluginId'>
) => {
  const { userIds } = getMentions(reply.content);
  const mentionedUserIds = await getExistingUserIds(userIds);
  const pulledInUserIds = mentionedUserIds.filter(
    (userId) => userId !== reply.userId
  );
  let newFollowerIds: number[] = [];

  if (pulledInUserIds.length > 0) {
    const latestReply = await getLatestThreadReply(reply.parentMessageId);
    const now = Date.now();

    const inserted = await db
      .insert(threadFollowers)
      .values(
        pulledInUserIds.map((userId) => ({
          userId,
          parentMessageId: reply.parentMessageId,
          lastReadMessageId: reply.id - 1,
          lastReplyAt: latestReply?.createdAt ?? now,
          createdAt: now
        }))
      )
      .onConflictDoNothing()
      .returning({ userId: threadFollowers.userId });

    newFollowerIds = inserted.map(({ userId }) => userId);
  }

  await refreshThreadFollowers([reply]);

  for (const userId of newFollowerIds) {
    eventBus.emit('thread:followed', {
      parentMessageId: reply.parentMessageId,
      channelId: reply.channelId,
      userId
    });
  }
};

export {
  followThreadOnEdit,
  followThreadOnReply,
  loadThreadParent,
  refreshThreadFollowers,
  setThreadFollow
};
