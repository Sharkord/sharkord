import { inArray, or } from 'drizzle-orm';
import { db } from '..';
import { refreshThreadFollowers } from '../../helpers/threads';
import { eventBus } from '../../plugins/event-bus';
import { publishMessagesDelete, publishReplyCount } from '../publishers';
import { messageFiles, messages } from '../schema';
import { removeFile } from './files';

type TDeletableMessage = {
  id: number;
  channelId: number;
  parentMessageId: number | null;
};

const deleteMessages = async (deleted: TDeletableMessage[]) => {
  if (deleted.length === 0) return;

  const ids = deleted.map(({ id }) => id);
  const { replies, attachedFiles } = db.transaction((tx) => {
    const replies = tx
      .select({
        id: messages.id,
        channelId: messages.channelId,
        parentMessageId: messages.parentMessageId
      })
      .from(messages)
      .where(inArray(messages.parentMessageId, ids))
      .all();

    const affected = tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        or(inArray(messages.id, ids), inArray(messages.parentMessageId, ids))
      );
    const attachedFiles = tx
      .select({ id: messageFiles.fileId })
      .from(messageFiles)
      .where(inArray(messageFiles.messageId, affected))
      .all();

    tx.delete(messages).where(inArray(messages.id, ids)).run();

    return { replies, attachedFiles };
  });

  await Promise.all(attachedFiles.map((file) => removeFile(file.id)));

  await publishMessagesDelete(deleted);

  const deletedIds = new Set(ids);
  const threads = new Map<number, number>();

  for (const { parentMessageId, channelId } of deleted) {
    if (parentMessageId && !deletedIds.has(parentMessageId)) {
      threads.set(parentMessageId, channelId);
    }
  }

  for (const [parentMessageId, channelId] of threads) {
    publishReplyCount(parentMessageId, channelId);
  }

  // a deleted reply may have been unread, or the mention that made a badge red
  await refreshThreadFollowers(
    Array.from(threads, ([parentMessageId, channelId]) => ({
      parentMessageId,
      channelId
    }))
  );

  const events = deleted.map(({ id, channelId, parentMessageId }) => ({
    channelId,
    messageId: id,
    parentMessageId
  }));

  for (const { id, channelId, parentMessageId } of replies) {
    if (deletedIds.has(id)) continue;

    events.push({ channelId, messageId: id, parentMessageId });
  }

  if (events.length === 1) {
    eventBus.emit('message:deleted', events[0]!);
  } else {
    await eventBus.emitChannelBatch('message:deleted', events);
  }
};

const deleteMessage = async (message: TDeletableMessage) =>
  deleteMessages([message]);

export { deleteMessage, deleteMessages };
