import { ServerEvents, type TJoinedMessage } from '@sharkord/shared';
import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import {
  createFakeSocket,
  initTest,
  sendFiles,
  sendMessage
} from '../../__tests__/helpers';
import { seedExpiredFiles } from '../../__tests__/seed';
import { findTestLog, tdb, testLogs } from '../../__tests__/setup';
import * as publishers from '../../db/publishers';
import { getMessage } from '../../db/queries/messages';
import { files, messageFiles, messages } from '../../db/schema';
import { PUBLIC_PATH } from '../../helpers/paths';
import { pubsub } from '../../utils/pubsub';
import { cleanupExpiredFiles } from '../cleanup-expired-files';

const EXPIRATION_SECONDS = 60;
const BATCH_SIZE = 500;
const LOCKED_FILES = BATCH_SIZE + 1;

const sendExpiringFiles = async (options?: Parameters<typeof sendFiles>[0]) => {
  const messageId = await sendFiles({
    content: '',
    fileNames: ['expiring.txt'],
    fileExpirationSeconds: EXPIRATION_SECONDS,
    ...options
  });

  const attachedFiles = await tdb
    .select({ id: files.id, name: files.name, expiresAt: files.expiresAt })
    .from(messageFiles)
    .innerJoin(files, eq(files.id, messageFiles.fileId))
    .where(eq(messageFiles.messageId, messageId))
    .orderBy(files.id);

  return { messageId, attachedFiles };
};

const cleanupAt = async (now: number) => {
  const clock = spyOn(Date, 'now').mockReturnValue(now);

  try {
    await cleanupExpiredFiles();
  } finally {
    clock.mockRestore();
  }
};

const cleanupAfterExpiration = () =>
  cleanupAt(Date.now() + EXPIRATION_SECONDS * 1000);

const existsOnDisk = (name: string) => fs.exists(path.join(PUBLIC_PATH, name));

const getFileRow = (fileId: number) =>
  tdb.select().from(files).where(eq(files.id, fileId)).limit(1).get();

const isMarkedAsExpired = async (messageId: number) => {
  const message = await tdb
    .select({ filesExpired: messages.filesExpired })
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1)
    .get();

  return message?.filesExpired;
};

const failToUnlink = (shouldFail: (name: string) => boolean) => {
  const unlink = fsSync.unlinkSync;

  return spyOn(fsSync, 'unlinkSync').mockImplementation((filePath) => {
    if (shouldFail(path.basename(String(filePath)))) {
      throw Object.assign(new Error('disk failure'), { code: 'EIO' });
    }

    unlink(filePath);
  });
};

const connect = (userId: number) =>
  initTest(userId, { socket: createFakeSocket() });

const subscriptions: { unsubscribe: () => void }[] = [];

const collectUpdates = (userId: number) => {
  const updates: TJoinedMessage[] = [];
  const events = pubsub.subscribeFor(userId, ServerEvents.MESSAGE_UPDATE);

  subscriptions.push(
    events.subscribe({ next: (message) => updates.push(message) })
  );

  return updates;
};

describe('cleanup expired files cron', () => {
  afterEach(() => {
    const opened = subscriptions.splice(0);

    opened.forEach((subscription) => subscription.unsubscribe());
  });

  test('should delete the file and keep the message, its thread and its pin', async () => {
    const { messageId, attachedFiles } = await sendExpiringFiles();
    const [file] = attachedFiles;
    const { caller } = await initTest(1);

    const replyId = await sendMessage(caller, {
      channelId: 1,
      content: 'A reply',
      files: [],
      parentMessageId: messageId
    });

    await caller.messages.setPinned({ messageId, pinned: true });

    expect(await existsOnDisk(file!.name)).toBe(true);

    await cleanupAt(file!.expiresAt!);

    expect(await existsOnDisk(file!.name)).toBe(false);
    expect(getFileRow(file!.id)).toBeUndefined();

    const message = await getMessage(messageId);
    const reply = await getMessage(replyId);

    expect(message).toMatchObject({
      files: [],
      filesExpired: true,
      pinned: true,
      replyCount: 1
    });
    expect(reply).toMatchObject({
      parentMessageId: messageId,
      filesExpired: false
    });
  });

  test('should finish when the file is already missing from disk', async () => {
    const { messageId, attachedFiles } = await sendExpiringFiles();
    const [file] = attachedFiles;

    await fs.unlink(path.join(PUBLIC_PATH, file!.name));
    await cleanupAfterExpiration();

    expect(getFileRow(file!.id)).toBeUndefined();
    expect(await isMarkedAsExpired(messageId)).toBe(true);
    expect(findTestLog('error', 'Error deleting expired file')).toBeUndefined();
  });

  test('should free the name only once both the disk copy and the row are gone', async () => {
    const { attachedFiles } = await sendExpiringFiles();
    const [file] = attachedFiles;
    const clock = spyOn(Date, 'now').mockReturnValue(file!.expiresAt!);

    const cleanup = cleanupExpiredFiles();
    const row = getFileRow(file!.id);
    const isOnDisk = fsSync.existsSync(path.join(PUBLIC_PATH, file!.name));

    await cleanup;

    clock.mockRestore();

    expect(row).toBeUndefined();
    expect(isOnDisk).toBe(false);
  });

  test('should keep a file the disk refuses to delete, clean the others and retry it later', async () => {
    const mixed = await sendExpiringFiles({
      fileNames: ['locked.txt', 'healthy.txt']
    });
    const other = await sendExpiringFiles({ fileNames: ['other.txt'] });
    const [locked, healthy] = mixed.attachedFiles;
    const [otherFile] = other.attachedFiles;

    const unlink = failToUnlink((name) => name === locked!.name);

    await cleanupAfterExpiration();

    expect(getFileRow(locked!.id)).toBeDefined();
    expect(await existsOnDisk(locked!.name)).toBe(true);
    expect(getFileRow(healthy!.id)).toBeUndefined();
    expect(await existsOnDisk(healthy!.name)).toBe(false);
    expect(getFileRow(otherFile!.id)).toBeUndefined();
    expect(await isMarkedAsExpired(mixed.messageId)).toBe(true);
    expect(await isMarkedAsExpired(other.messageId)).toBe(true);
    expect(findTestLog('error', 'Error deleting expired file')).toBeDefined();

    unlink.mockRestore();

    await cleanupAfterExpiration();

    expect(getFileRow(locked!.id)).toBeUndefined();
    expect(await existsOnDisk(locked!.name)).toBe(false);
  });

  test('should not mark or announce a message that lost none of its files', async () => {
    await connect(1);

    const { messageId, attachedFiles } = await sendExpiringFiles();
    const unlink = failToUnlink(() => true);
    const updates = collectUpdates(1);

    await cleanupAfterExpiration();

    expect(getFileRow(attachedFiles[0]!.id)).toBeDefined();
    expect(await isMarkedAsExpired(messageId)).toBe(false);
    expect(updates).toEqual([]);

    unlink.mockRestore();

    await cleanupAfterExpiration();

    expect(await isMarkedAsExpired(messageId)).toBe(true);
    expect(updates.map(({ id }) => id)).toEqual([messageId]);
  });

  test.each([
    ['an earlier expiration', 1],
    ['the same expiration', 0]
  ])(
    'should get past more than a batch of failures with %s',
    async (_, lockedHeadStartMs) => {
      const expiresAt = Date.now() - 1000;

      await seedExpiredFiles(tdb, LOCKED_FILES, expiresAt - lockedHeadStartMs);

      const { messageId, attachedFiles } = await sendExpiringFiles();
      const [file] = attachedFiles;

      await tdb.update(files).set({ expiresAt }).where(eq(files.id, file!.id));

      failToUnlink((name) => name.startsWith('expired-'));

      await cleanupExpiredFiles();

      const remaining = await tdb.$count(
        files,
        eq(files.expiresAt, expiresAt - lockedHeadStartMs)
      );

      expect(remaining).toBe(LOCKED_FILES);
      expect(getFileRow(file!.id)).toBeUndefined();
      expect(await existsOnDisk(file!.name)).toBe(false);
      expect(await isMarkedAsExpired(messageId)).toBe(true);
    }
  );

  test('should publish one update per message, matching what the message query returns', async () => {
    await connect(1);

    const root = await sendExpiringFiles({ fileNames: ['one.txt', 'two.txt'] });
    const reply = await sendExpiringFiles({ parentMessageId: root.messageId });
    const updates = collectUpdates(1);

    await cleanupAfterExpiration();

    const rootUpdates = updates.filter(({ id }) => id === root.messageId);
    const replyUpdates = updates.filter(({ id }) => id === reply.messageId);

    expect(updates).toHaveLength(2);
    expect(rootUpdates).toEqual([(await getMessage(root.messageId))!]);
    expect(replyUpdates).toEqual([(await getMessage(reply.messageId))!]);
    expect(rootUpdates[0]).toMatchObject({
      files: [],
      filesExpired: true,
      replyCount: 1,
      replyUserIds: [1]
    });
    expect(replyUpdates[0]).not.toHaveProperty('replyCount');
  });

  test('should only tell the users who can see the channel', async () => {
    await Promise.all([1, 2, 3, 4].map(connect));

    const inPrivateChannel = await sendExpiringFiles({ channelId: 5 });
    const inDirectMessage = await sendExpiringFiles({
      userId: 3,
      channelId: 3
    });

    const [ownerUpdates, deniedUpdates, senderUpdates, recipientUpdates] = [
      1, 2, 3, 4
    ].map(collectUpdates);

    await cleanupAfterExpiration();

    const getIds = (updates: TJoinedMessage[] | undefined) => {
      const ids = updates!.map(({ id }) => id);

      return ids.sort((a, b) => a - b);
    };

    expect(getIds(ownerUpdates)).toEqual([inPrivateChannel.messageId]);
    expect(getIds(deniedUpdates)).toEqual([]);
    expect(getIds(senderUpdates)).toEqual([
      inPrivateChannel.messageId,
      inDirectMessage.messageId
    ]);
    expect(getIds(recipientUpdates)).toEqual([
      inPrivateChannel.messageId,
      inDirectMessage.messageId
    ]);
  });

  test('should leave files that have not expired or never expire alone', async () => {
    const expiring = await sendExpiringFiles();
    const permanent = await sendExpiringFiles({ fileExpirationSeconds: null });
    const [expiringFile] = expiring.attachedFiles;
    const [permanentFile] = permanent.attachedFiles;

    await cleanupAt(expiringFile!.expiresAt! - 1);

    expect(getFileRow(expiringFile!.id)).toBeDefined();
    expect(await existsOnDisk(expiringFile!.name)).toBe(true);
    expect(await isMarkedAsExpired(expiring.messageId)).toBe(false);

    await cleanupAt(expiringFile!.expiresAt!);

    expect(getFileRow(expiringFile!.id)).toBeUndefined();
    expect(getFileRow(permanentFile!.id)).toBeDefined();
    expect(await existsOnDisk(permanentFile!.name)).toBe(true);
    expect(await isMarkedAsExpired(permanent.messageId)).toBe(false);
  });

  test('should stay silent when there is nothing to clean', async () => {
    const publish = spyOn(publishers, 'publishMessagesUpdate');

    testLogs.length = 0;

    await cleanupExpiredFiles();

    expect(testLogs.filter(({ level }) => level !== 'debug')).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
    expect(await tdb.$count(files)).toBe(2);
  });
});
