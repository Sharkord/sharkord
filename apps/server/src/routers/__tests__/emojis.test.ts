import type { TTempFile } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { initTest, uploadFile } from '../../__tests__/helpers';
import { tdb } from '../../__tests__/setup';
import { settings } from '../../db/schema';
import { eventBus } from '../../plugins/event-bus';

describe('emojis router', () => {
  test('should throw when user lacks permissions (add)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.emojis.add([
        {
          fileId: 'test-file-id',
          name: 'test_emoji'
        }
      ])
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should throw when user lacks permissions (getAll)', async () => {
    const { caller } = await initTest(2);

    await expect(caller.emojis.getAll()).rejects.toThrow(
      'Insufficient permissions'
    );
  });

  test('should throw when user lacks permissions (update)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.emojis.update({
        emojiId: 1,
        name: 'updated_emoji'
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should throw when user lacks permissions (delete)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.emojis.delete({
        emojiId: 1
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should get all emojis', async () => {
    const { caller } = await initTest();

    const emojis = await caller.emojis.getAll();

    expect(emojis).toBeDefined();
    expect(Array.isArray(emojis)).toBe(true);
  });

  test('should add a single emoji', async () => {
    const { caller, mockedToken } = await initTest();

    const file = new File(['emoji content'], 'emoji.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: uploadData.id,
        name: 'test_emoji'
      }
    ]);

    const emojis = await caller.emojis.getAll();
    const addedEmoji = emojis.find((e) => e.name === 'test_emoji');

    expect(addedEmoji).toBeDefined();
    expect(addedEmoji!.name).toBe('test_emoji');
    expect(addedEmoji!.fileId).toBeDefined();
    expect(addedEmoji!.userId).toBe(1);
  });

  test('should sign emoji files only when signed urls include assets', async () => {
    const { caller, mockedToken } = await initTest();

    const file = new File(['emoji content'], 'emoji.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    await caller.emojis.add([{ fileId: uploadData.id, name: 'signed_emoji' }]);

    await tdb.update(settings).set({
      storageSignedUrlsEnabled: true,
      storageSignedUrlsIncludeAssets: false
    });

    const unsigned = await caller.emojis.getAll();
    const unsignedEmoji = unsigned.find((e) => e.name === 'signed_emoji');

    expect(unsignedEmoji!.file._accessToken).toBeUndefined();

    await tdb.update(settings).set({ storageSignedUrlsIncludeAssets: true });

    const signed = await caller.emojis.getAll();
    const signedEmoji = signed.find((e) => e.name === 'signed_emoji');

    expect(signedEmoji!.file._accessToken).toBeDefined();
  });

  test('should add multiple emojis at once', async () => {
    const { caller, mockedToken } = await initTest();

    const file1 = new File(['emoji 1'], 'emoji1.png', { type: 'image/png' });
    const file2 = new File(['emoji 2'], 'emoji2.png', { type: 'image/png' });

    const upload1 = await uploadFile(file1, mockedToken);
    const upload2 = await uploadFile(file2, mockedToken);

    const data1 = (await upload1.json()) as TTempFile;
    const data2 = (await upload2.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: data1.id,
        name: 'emoji_one'
      },
      {
        fileId: data2.id,
        name: 'emoji_two'
      }
    ]);

    const emojis = await caller.emojis.getAll();

    expect(emojis.find((e) => e.name === 'emoji_one')).toBeDefined();
    expect(emojis.find((e) => e.name === 'emoji_two')).toBeDefined();
  });

  test('should generate unique emoji name if duplicate', async () => {
    const { caller, mockedToken } = await initTest();

    const file1 = new File(['emoji 1'], 'emoji1.png', { type: 'image/png' });
    const file2 = new File(['emoji 2'], 'emoji2.png', { type: 'image/png' });

    const upload1 = await uploadFile(file1, mockedToken);
    const upload2 = await uploadFile(file2, mockedToken);

    const data1 = (await upload1.json()) as TTempFile;
    const data2 = (await upload2.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: data1.id,
        name: 'duplicate_name'
      }
    ]);

    await caller.emojis.add([
      {
        fileId: data2.id,
        name: 'duplicate_name'
      }
    ]);

    const emojis = await caller.emojis.getAll();
    const duplicateEmojis = emojis.filter((e) =>
      e.name.startsWith('duplicate_name')
    );

    expect(duplicateEmojis.length).toBe(2);
    expect(duplicateEmojis[0]!.name).not.toBe(duplicateEmojis[1]!.name);
  });

  test('should update emoji name', async () => {
    const { caller, mockedToken } = await initTest();

    const file = new File(['emoji content'], 'emoji.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: uploadData.id,
        name: 'original_name'
      }
    ]);

    const emojis = await caller.emojis.getAll();
    const emoji = emojis.find((e) => e.name === 'original_name');

    expect(emoji).toBeDefined();

    await caller.emojis.update({
      emojiId: emoji!.id,
      name: 'updated_name'
    });

    const updatedEmojis = await caller.emojis.getAll();
    const updatedEmoji = updatedEmojis.find((e) => e.id === emoji!.id);

    expect(updatedEmoji).toBeDefined();
    expect(updatedEmoji!.name).toBe('updated_name');
    expect(
      updatedEmojis.find((e) => e.name === 'original_name')
    ).toBeUndefined();
  });

  test('should allow renaming an emoji to the name it already has', async () => {
    const { caller, mockedToken } = await initTest();

    const file = new File(['noop rename'], 'noop.png', { type: 'image/png' });
    const upload = await uploadFile(file, mockedToken);
    const data = (await upload.json()) as TTempFile;

    await caller.emojis.add([{ fileId: data.id, name: 'same_name' }]);

    const emoji = (await caller.emojis.getAll()).find(
      (e) => e.name === 'same_name'
    );

    // the uniqueness check used to match the row being edited, so a no-op rename
    // reported that the name was already taken by itself
    await caller.emojis.update({ emojiId: emoji!.id, name: 'same_name' });

    const after = (await caller.emojis.getAll()).find(
      (e) => e.id === emoji!.id
    );

    expect(after!.name).toBe('same_name');
  });

  test('should throw when updating emoji to existing name', async () => {
    const { caller, mockedToken } = await initTest();

    const file1 = new File(['emoji 1'], 'emoji1.png', { type: 'image/png' });
    const file2 = new File(['emoji 2'], 'emoji2.png', { type: 'image/png' });

    const upload1 = await uploadFile(file1, mockedToken);
    const upload2 = await uploadFile(file2, mockedToken);

    const data1 = (await upload1.json()) as TTempFile;
    const data2 = (await upload2.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: data1.id,
        name: 'emoji_first'
      },
      {
        fileId: data2.id,
        name: 'emoji_second'
      }
    ]);

    const emojis = await caller.emojis.getAll();
    const secondEmoji = emojis.find((e) => e.name === 'emoji_second');

    await expect(
      caller.emojis.update({
        emojiId: secondEmoji!.id,
        name: 'emoji_first'
      })
    ).rejects.toThrow('An emoji with this name already exists');
  });

  test('should throw when updating non-existing emoji', async () => {
    const { caller } = await initTest();

    await expect(
      caller.emojis.update({
        emojiId: 999,
        name: 'non_existing'
      })
    ).rejects.toThrow('Emoji not found');
  });

  test('should delete emoji', async () => {
    const { caller, mockedToken } = await initTest();

    const file = new File(['emoji to delete'], 'emoji.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: uploadData.id,
        name: 'emoji_to_delete'
      }
    ]);

    const emojis = await caller.emojis.getAll();
    const emoji = emojis.find((e) => e.name === 'emoji_to_delete');

    expect(emoji).toBeDefined();

    await caller.emojis.delete({
      emojiId: emoji!.id
    });

    const remainingEmojis = await caller.emojis.getAll();

    expect(remainingEmojis.find((e) => e.id === emoji!.id)).toBeUndefined();
  });

  test('should throw when deleting non-existing emoji', async () => {
    const { caller } = await initTest();

    await expect(
      caller.emojis.delete({
        emojiId: 999
      })
    ).rejects.toThrow('Emoji not found');
  });

  test('should preserve emoji fileId after update', async () => {
    const { caller, mockedToken } = await initTest();

    const file = new File(['emoji'], 'emoji.png', { type: 'image/png' });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    await caller.emojis.add([
      {
        fileId: uploadData.id,
        name: 'test_emoji'
      }
    ]);

    const emojis = await caller.emojis.getAll();
    const emoji = emojis.find((e) => e.name === 'test_emoji');
    const originalFileId = emoji!.fileId;

    await caller.emojis.update({
      emojiId: emoji!.id,
      name: 'updated_emoji'
    });

    const updatedEmojis = await caller.emojis.getAll();
    const updatedEmoji = updatedEmojis.find((e) => e.id === emoji!.id);

    expect(updatedEmoji!.fileId).toBe(originalFileId);
  });

  test('should reject an oversized batch of emojis', async () => {
    const { caller } = await initTest();

    const batch = Array.from({ length: 21 }, (_, index) => ({
      fileId: `temp-${index}`,
      name: `emoji_${index}`
    }));

    await expect(caller.emojis.add(batch)).rejects.toThrow();
  });

  test('should reject an empty batch of emojis', async () => {
    const { caller } = await initTest();

    await expect(caller.emojis.add([])).rejects.toThrow();
  });

  test('should announce every new emoji to plugins', async () => {
    const { caller, mockedToken } = await initTest();
    const seen: { name: string; userId: number }[] = [];

    const file = new File(['emoji content'], 'emoji.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    const unregister = eventBus.register(
      'test-plugin',
      'emoji:created',
      ({ name, userId }) => {
        seen.push({ name, userId });
      }
    );

    await caller.emojis.add([{ fileId: uploadData.id, name: 'announced' }]);

    await Bun.sleep(0);
    unregister();

    expect(seen).toEqual([{ name: 'announced', userId: 1 }]);
  });

  test('should announce a renamed and a deleted emoji to plugins', async () => {
    const { caller, mockedToken } = await initTest();
    const seen: unknown[] = [];

    const file = new File(['emoji content'], 'emoji.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploadData = (await uploadResponse.json()) as TTempFile;

    await caller.emojis.add([{ fileId: uploadData.id, name: 'before' }]);

    const allEmojis = await caller.emojis.getAll();
    const emoji = allEmojis.find((e) => e.name === 'before');

    const unregisterUpdated = eventBus.register(
      'test-plugin',
      'emoji:updated',
      (payload) => {
        seen.push(payload);
      }
    );
    const unregisterDeleted = eventBus.register(
      'test-plugin',
      'emoji:deleted',
      (payload) => {
        seen.push(payload);
      }
    );

    await caller.emojis.update({ emojiId: emoji!.id, name: 'after' });
    await caller.emojis.delete({ emojiId: emoji!.id });

    await Bun.sleep(0);
    unregisterUpdated();
    unregisterDeleted();

    expect(seen).toEqual([
      { emojiId: emoji!.id, name: 'after', previousName: 'before' },
      { emojiId: emoji!.id, name: 'after' }
    ]);
  });

  test('should not announce a delete of a missing emoji to plugins', async () => {
    const { caller } = await initTest();
    const seen: unknown[] = [];

    const unregister = eventBus.register(
      'test-plugin',
      'emoji:deleted',
      (payload) => {
        seen.push(payload);
      }
    );

    await expect(caller.emojis.delete({ emojiId: 999 })).rejects.toThrow(
      'Emoji not found'
    );

    await Bun.sleep(0);
    unregister();

    expect(seen).toEqual([]);
  });
});
