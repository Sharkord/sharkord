import { getErrorMessage, type TFile, type TMessage } from '@sharkord/shared';
import { eq, inArray } from 'drizzle-orm';
import fs from 'fs/promises';
import path from 'path';
import { db, type TTransaction } from '..';
import { PUBLIC_PATH } from '../../helpers/paths';
import { logger } from '../../logger';
import { files, messageFiles, messages } from '../schema';

const removeFile = async (fileId: number): Promise<TFile | undefined> => {
  const removedFile = await db
    .delete(files)
    .where(eq(files.id, fileId))
    .returning()
    .get();

  if (removedFile) {
    try {
      const filePath = path.join(PUBLIC_PATH, removedFile.name);

      logger.debug('Deleting file from disk: %s', filePath);

      await fs.unlink(filePath);
    } catch (error) {
      logger.error('Error deleting file from disk: %s', getErrorMessage(error));
    }
  }

  return removedFile;
};

const attachFilesToMessage = (
  tx: TTransaction,
  message: Pick<TMessage, 'id' | 'createdAt'>,
  fileIds: number[],
  expirationSeconds: number | null
) => {
  if (fileIds.length === 0) return;

  tx.insert(messageFiles)
    .values(
      fileIds.map((fileId) => ({
        messageId: message.id,
        fileId,
        createdAt: message.createdAt
      }))
    )
    .run();

  if (expirationSeconds === null) return;

  tx.update(files)
    .set({ expiresAt: message.createdAt + expirationSeconds * 1000 })
    .where(inArray(files.id, fileIds))
    .run();
};

const deleteExpiredFiles = (fileIds: number[]): number[] =>
  db.transaction((tx) => {
    const messageIds = tx
      .select({ id: messageFiles.messageId })
      .from(messageFiles)
      .where(inArray(messageFiles.fileId, fileIds));

    const affectedMessages = tx
      .update(messages)
      .set({ filesExpired: true })
      .where(inArray(messages.id, messageIds))
      .returning({ id: messages.id })
      .all();

    tx.delete(files).where(inArray(files.id, fileIds)).run();

    return affectedMessages.map(({ id }) => id);
  });

export { attachFilesToMessage, deleteExpiredFiles, removeFile };
