import { getErrorMessage } from '@sharkord/shared';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import { deleteExpiredFiles } from '../db/mutations/files';
import { publishMessagesUpdate } from '../db/publishers';
import { getExpiredFiles, type TExpiredFile } from '../db/queries/files';
import { PUBLIC_PATH } from '../helpers/paths';
import { logger } from '../logger';

const deleteFromDisk = ({ name }: TExpiredFile): boolean => {
  try {
    fs.unlinkSync(path.join(PUBLIC_PATH, name));

    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;

    logger.error(
      'Error deleting expired file %s from disk: %s',
      name,
      getErrorMessage(error)
    );

    return false;
  }
};

const cleanupBatch = async (expiredFiles: TExpiredFile[]) => {
  const deletedFiles = expiredFiles.filter(deleteFromDisk);
  const deletedFileIds = deletedFiles.map(({ id }) => id);

  if (deletedFileIds.length === 0) return;

  const messageIds = deleteExpiredFiles(deletedFileIds);

  logger.info(
    `${chalk.dim('[Cron]')} Cleaned up ${deletedFileIds.length} expired files.`
  );

  await publishMessagesUpdate(messageIds);
};

const cleanupExpiredFiles = async () => {
  const now = Date.now();
  let expiredFiles = getExpiredFiles(now);

  while (expiredFiles.length > 0) {
    await cleanupBatch(expiredFiles);

    expiredFiles = getExpiredFiles(now, expiredFiles.at(-1));
  }
};

export { cleanupExpiredFiles };
