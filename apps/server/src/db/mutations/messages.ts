import { inArray } from 'drizzle-orm';
import { db } from '..';
import { refreshThreadFollowers } from '../../helpers/threads';
import { eventBus } from '../../plugins/event-bus';
import { publishMessagesDelete, publishReplyCount } from '../publishers';
import { getFilesByMessageIds } from '../queries/files';
import { messages } from '../schema';
import { removeFile } from './files';

type TDeletableMessage = {
  id: number;
  channelId: number;
  parentMessageId: number | null;
};

const deleteMessages = async (deleted: TDeletableMessage[]) => {
  if (deleted.length === 0) return;

  const ids = deleted.map(({ id }) => id);
  const attachedFiles = await getFilesByMessageIds(ids);

  await db.delete(messages).where(inArray(messages.id, ids));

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
    // a deleted reply may have been unread, or the mention that made a badge red
    await refreshThreadFollowers(parentMessageId, channelId);
  }

  for (const { id, channelId } of deleted) {
    eventBus.emit('message:deleted', { channelId, messageId: id });
  }
};

const deleteMessage = async (message: TDeletableMessage) =>
  deleteMessages([message]);

export { deleteMessage, deleteMessages };
