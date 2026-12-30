import type { EventPayloads } from '@sharkord/plugin-sdk';
import {
  ChannelPermission,
  DEFAULT_MESSAGES_LIMIT,
  MESSAGE_MAX_LENGTH,
  Permission,
  REACTION_EMOJI_MAX_LENGTH
} from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { and, eq, isNotNull } from 'drizzle-orm';
import {
  initTest,
  sendFiles,
  sendMessage,
  uploadFile
} from '../../__tests__/helpers';
import { tdb } from '../../__tests__/setup';
import {
  files,
  messageFiles,
  messageReactions,
  messages,
  rolePermissions,
  settings
} from '../../db/schema';
import { buildMediaProxyUrl } from '../../helpers/media-proxy';
import { getRateLimit } from '../../helpers/rate-limits';
import { eventBus } from '../../plugins/event-bus';

describe('messages router', () => {
  test('should hand out proxy urls for embedded media when the media proxy is on', async () => {
    const { caller } = await initTest(1);

    const { messages: page } = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const embedMessage = page.find(({ id }) => id === 3);

    expect(embedMessage?.metadata).toEqual([
      {
        kind: 'media',
        url: 'https://media.example.com/cat.png',
        title: 'cat.png',
        description: '',
        mediaType: 'image',
        proxyUrl: buildMediaProxyUrl('https://media.example.com/cat.png')
      },
      {
        kind: 'open_graph',
        url: 'https://blog.example.com/post',
        title: 'A post',
        mediaType: 'website',
        images: [buildMediaProxyUrl('https://blog.example.com/cover.jpg')],
        favicons: [buildMediaProxyUrl('https://blog.example.com/favicon.ico')]
      }
    ]);
  });

  test('should hand out the original embed urls when the media proxy is off', async () => {
    await tdb.update(settings).set({ storageMediaProxyEnabled: false });

    const { caller } = await initTest(1);

    const { messages: page } = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const embedMessage = page.find(({ id }) => id === 3);
    const stored = await tdb
      .select({ metadata: messages.metadata })
      .from(messages)
      .where(eq(messages.id, 3))
      .get();

    expect(embedMessage?.metadata).toEqual(stored!.metadata);
  });

  test('should drop the empty previews older versions stored', async () => {
    const stored = await tdb
      .select({ metadata: messages.metadata })
      .from(messages)
      .where(eq(messages.id, 3))
      .get();

    await tdb
      .update(messages)
      .set({ metadata: [null, ...stored!.metadata!, null] as never })
      .where(eq(messages.id, 3));

    await tdb.update(settings).set({ storageMediaProxyEnabled: false });

    const { caller } = await initTest(1);

    const { messages: page } = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const embedMessage = page.find(({ id }) => id === 3);

    expect(embedMessage?.metadata).toEqual(stored!.metadata);
  });

  test('should drop the empty previews behind the media proxy too', async () => {
    const stored = await tdb
      .select({ metadata: messages.metadata })
      .from(messages)
      .where(eq(messages.id, 3))
      .get();

    await tdb
      .update(messages)
      .set({ metadata: [null, ...stored!.metadata!] as never })
      .where(eq(messages.id, 3));

    const { caller } = await initTest(1);

    const { messages: page } = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const embedMessage = page.find(({ id }) => id === 3);

    expect(embedMessage?.metadata).toHaveLength(stored!.metadata!.length);
  });

  test('should hide stored previews while link previews are off', async () => {
    await tdb.update(settings).set({ enableLinkPreviews: false });

    const { caller } = await initTest(1);

    const { messages: page } = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const embedMessage = page.find(({ id }) => id === 3);
    const stored = await tdb
      .select({ metadata: messages.metadata })
      .from(messages)
      .where(eq(messages.id, 3))
      .get();

    expect(embedMessage?.metadata).toBeNull();
    expect(stored!.metadata).not.toBeNull();
  });

  test('should throw when user lacks permissions (edit - not own message)', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    await caller1.messages.send({
      channelId: 1,
      content: 'Original message',
      files: []
    });

    const messages = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await expect(
      caller2.messages.edit({
        messageId,
        content: 'Edited message'
      })
    ).rejects.toThrow('You do not have permission to edit this message');
  });

  test('should throw when user lacks permissions (delete - not own message)', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    await caller1.messages.send({
      channelId: 1,
      content: 'Message to delete',
      files: []
    });

    const messages = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await expect(
      caller2.messages.delete({
        messageId
      })
    ).rejects.toThrow('You do not have permission to delete this message');
  });

  test('should clear pin metadata when unpinning', async () => {
    const { caller } = await initTest();

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'pin me'
    });

    await caller.messages.setPinned({ messageId, pinned: true });

    const pinned = await tdb
      .select({
        pinned: messages.pinned,
        pinnedAt: messages.pinnedAt,
        pinnedBy: messages.pinnedBy
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .get();

    expect(pinned?.pinned).toBe(true);
    expect(pinned?.pinnedAt).toBeGreaterThan(0);
    expect(pinned?.pinnedBy).toBe(1);

    await caller.messages.setPinned({ messageId, pinned: false });

    const unpinned = await tdb
      .select({
        pinned: messages.pinned,
        pinnedAt: messages.pinnedAt,
        pinnedBy: messages.pinnedBy
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .get();

    // an unpinned message must not record who unpinned it in the field that means
    // "who pinned it"
    expect(unpinned?.pinned).toBe(false);
    expect(unpinned?.pinnedAt).toBeNull();
    expect(unpinned?.pinnedBy).toBeNull();
  });

  test('should emit pin events only when the state changes', async () => {
    const { caller } = await initTest();
    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'pin once'
    });
    const changes: boolean[] = [];

    const offPin = eventBus.register('test-plugin', 'message:pinned', () => {
      changes.push(true);
    });
    const offUnpin = eventBus.register(
      'test-plugin',
      'message:unpinned',
      () => {
        changes.push(false);
      }
    );

    try {
      for (const pinned of [false, true, true, false, false]) {
        await caller.messages.setPinned({ messageId, pinned });

        const message = await caller.messages.getOne({ messageId });

        expect(!!message.pinned).toBe(pinned);
      }

      expect(changes).toEqual([true, false]);
    } finally {
      offPin();
      offUnpin();
    }
  });

  test('should reject pinning a thread reply', async () => {
    const { caller } = await initTest();
    const messageId = await sendMessage(caller, {
      channelId: 1,
      parentMessageId: 1,
      content: 'thread reply'
    });

    await expect(
      caller.messages.setPinned({ messageId, pinned: false })
    ).rejects.toThrow('Cannot pin a thread message');
  });

  test('should throw when user lacks permissions (setPinned)', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    const messageId = await sendMessage(caller1, {
      channelId: 1,
      content: 'pin me'
    });

    await expect(
      caller2.messages.setPinned({ messageId, pinned: true })
    ).rejects.toThrow('Insufficient permissions');

    const message = await tdb
      .select({ pinned: messages.pinned })
      .from(messages)
      .where(eq(messages.id, messageId))
      .get();

    expect(message?.pinned).toBe(false);
  });

  test('should throw when user lacks permissions (toggleReaction)', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    await caller1.messages.send({
      channelId: 1,
      content: 'Message to react to',
      files: []
    });

    const messages = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await expect(
      caller2.messages.toggleReaction({
        messageId,
        emoji: '👍'
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should send a new message', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Test message content',
      files: []
    });

    const messages = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    expect(messages.messages).toBeDefined();
    expect(messages.messages.length).toBeGreaterThan(0);

    const sentMessage = messages.messages[0];

    expect(sentMessage!.content).toBe('Test message content');
    expect(sentMessage!.channelId).toBe(1);
    expect(sentMessage!.userId).toBe(1);
  });

  test('should get messages from channel', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 2,
      content: 'Message 1',
      files: []
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Message 2',
      files: []
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Message 3',
      files: []
    });

    const result = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    expect(result.messages).toBeDefined();
    expect(Array.isArray(result.messages)).toBe(true);
    expect(result.messages.length).toBe(3);
  });

  test('should search messages and message files', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Needle message from search test',
      files: []
    });

    const now = Date.now();

    const [insertedFile] = await tdb
      .insert(files)
      .values({
        name: `search-${now}.pdf`,
        originalName: 'needle-document.pdf',
        md5: `md5-${now}`,
        userId: 1,
        size: 1234,
        mimeType: 'application/pdf',
        extension: 'pdf',
        createdAt: now
      })
      .returning({ id: files.id });

    await tdb.insert(messageFiles).values({
      messageId,
      fileId: insertedFile!.id,
      createdAt: now
    });

    const result = await caller.messages.search({
      query: 'needle'
    });

    expect(result.messages.some((message) => message.id === messageId)).toBe(
      true
    );
    expect(
      result.files.some(
        (item) => item.file.originalName === 'needle-document.pdf'
      )
    ).toBe(true);
  });

  test('should not return private channel matches without access', async () => {
    const { caller: owner } = await initTest(1);
    const { caller: member } = await initTest(2);

    await owner.channels.update({
      channelId: 1,
      name: 'General',
      topic: 'General text channel',
      private: true
    });

    await owner.channels.updatePermissions({
      channelId: 1,
      roleId: 2,
      permissions: [ChannelPermission.SEND_MESSAGES]
    });

    const messageId = await sendMessage(owner, {
      channelId: 1,
      content: 'ultra-secret-search-term',
      files: []
    });

    const now = Date.now();

    const [insertedFile] = await tdb
      .insert(files)
      .values({
        name: `secret-${now}.txt`,
        originalName: 'ultra-secret-search-file.txt',
        md5: `md5-secret-${now}`,
        userId: 1,
        size: 42,
        mimeType: 'text/plain',
        extension: 'txt',
        createdAt: now
      })
      .returning({ id: files.id });

    await tdb.insert(messageFiles).values({
      messageId,
      fileId: insertedFile!.id,
      createdAt: now
    });

    const deniedResult = await member.messages.search({
      query: 'ultra-secret-search'
    });

    expect(deniedResult.messages.length).toBe(0);
    expect(deniedResult.files.length).toBe(0);

    const ownerResult = await owner.messages.search({
      query: 'ultra-secret-search'
    });

    expect(ownerResult.messages.length).toBeGreaterThan(0);
    expect(ownerResult.files.length).toBeGreaterThan(0);
  });

  test('should not return DM matches even for participants', async () => {
    const { caller: userA } = await initTest(3);
    const { caller: outsider } = await initTest(2);

    const participantResult = await userA.messages.search({
      query: 'hello user b'
    });

    const outsiderResult = await outsider.messages.search({
      query: 'hello user b'
    });

    expect(participantResult.messages.length).toBe(0);
    expect(participantResult.files.length).toBe(0);
    expect(outsiderResult.messages.length).toBe(0);
    expect(outsiderResult.files.length).toBe(0);
  });

  test('should not return DM matches for owner if not participant', async () => {
    const { caller: owner } = await initTest(1);
    const { caller: userA } = await initTest(3);

    const participantResult = await userA.messages.search({
      query: 'hello user b'
    });

    const ownerResult = await owner.messages.search({
      query: 'hello user b'
    });

    expect(participantResult.messages.length).toBe(0);
    expect(participantResult.files.length).toBe(0);
    expect(ownerResult.messages.length).toBe(0);
    expect(ownerResult.files.length).toBe(0);
  });

  test('should only search files attached to messages', async () => {
    const { caller } = await initTest(1);

    const now = Date.now();

    await tdb.insert(files).values({
      name: `avatar-${now}.png`,
      originalName: 'search-only-avatar.png',
      md5: `avatar-md5-${now}`,
      userId: 1,
      size: 2048,
      mimeType: 'image/png',
      extension: 'png',
      createdAt: now
    });

    const result = await caller.messages.search({
      query: 'search-only-avatar'
    });

    expect(result.files.length).toBe(0);
  });

  test('should handle SQL injection-like query safely', async () => {
    const { caller } = await initTest(1);

    await caller.messages.send({
      channelId: 1,
      content: "literal payload ' OR 1=1 -- in text",
      files: []
    });

    await caller.messages.send({
      channelId: 1,
      content: 'normal unrelated message',
      files: []
    });

    const result = await caller.messages.search({
      query: "' OR 1=1 --"
    });

    expect(result.messages.length).toBe(1);
    expect(result.messages[0]?.plainContent.toLowerCase()).toContain(
      "' or 1=1 --"
    );
    expect(result.files.length).toBe(0);
  });

  test('should not leak private matches when public matches exist', async () => {
    const { caller: owner } = await initTest(1);
    const { caller: member } = await initTest(2);

    await owner.channels.update({
      channelId: 1,
      name: 'General',
      topic: 'General text channel',
      private: true
    });

    await owner.channels.updatePermissions({
      channelId: 1,
      roleId: 2,
      permissions: [ChannelPermission.SEND_MESSAGES]
    });

    const privateMessageId = await sendMessage(owner, {
      channelId: 1,
      content: 'scope-token private',
      files: []
    });

    const publicMessageId = await sendMessage(owner, {
      channelId: 2,
      content: 'scope-token public',
      files: []
    });

    const now = Date.now();

    const [privateFile] = await tdb
      .insert(files)
      .values({
        name: `scope-private-${now}.txt`,
        originalName: 'scope-token-private-file.txt',
        md5: `scope-private-md5-${now}`,
        userId: 1,
        size: 64,
        mimeType: 'text/plain',
        extension: 'txt',
        createdAt: now
      })
      .returning({ id: files.id });

    const [publicFile] = await tdb
      .insert(files)
      .values({
        name: `scope-public-${now}.txt`,
        originalName: 'scope-token-public-file.txt',
        md5: `scope-public-md5-${now}`,
        userId: 1,
        size: 64,
        mimeType: 'text/plain',
        extension: 'txt',
        createdAt: now
      })
      .returning({ id: files.id });

    await tdb.insert(messageFiles).values({
      messageId: privateMessageId,
      fileId: privateFile!.id,
      createdAt: now
    });

    await tdb.insert(messageFiles).values({
      messageId: publicMessageId,
      fileId: publicFile!.id,
      createdAt: now
    });

    const result = await member.messages.search({
      query: 'scope-token'
    });

    expect(
      result.messages.some((message) => message.id === publicMessageId)
    ).toBe(true);
    expect(
      result.messages.some((message) => message.id === privateMessageId)
    ).toBe(false);
    expect(
      result.files.some((fileMatch) =>
        fileMatch.file.originalName.includes('scope-token-public-file')
      )
    ).toBe(true);
    expect(
      result.files.some((fileMatch) =>
        fileMatch.file.originalName.includes('scope-token-private-file')
      )
    ).toBe(false);
  });

  // the flag is what tells the user their results were cut off. it is set by three separate
  // conditions and a wrong one is silent: the list just ends, with no sign there was more
  test('should not flag a narrow search as truncated', async () => {
    const { caller } = await initTest(1);

    await caller.messages.send({
      channelId: 1,
      content: 'a distinctive needle in the haystack'
    });

    const result = await caller.messages.search({ query: 'needle' });

    expect(result.messages.length).toBe(1);
    expect(result.truncated).toBe(false);
  });

  test('should match a query with repeated whitespace between words', async () => {
    const { caller } = await initTest(1);

    await caller.messages.send({
      channelId: 1,
      content: 'a distinctive needle in the haystack'
    });

    const result = await caller.messages.search({ query: 'needle  in\tthe' });

    expect(result.messages.length).toBe(1);
  });

  test('should flag a search with more matches than it returns as truncated', async () => {
    const { caller } = await initTest(1);

    const now = Date.now();

    // inserted rather than sent: filling the limit through the route trips its
    // rate limiter
    await tdb.insert(messages).values(
      Array.from({ length: 26 }).map((_, index) => ({
        channelId: 1,
        userId: 1,
        content: `repeated haystack line ${index}`,
        metadata: null,
        createdAt: now + index
      }))
    );

    const result = await caller.messages.search({ query: 'haystack' });

    expect(result.messages.length).toBe(25);
    expect(result.truncated).toBe(true);
  });

  test('should not flag a search whose matches exactly fill the limit', async () => {
    const { caller } = await initTest(1);

    const now = Date.now();

    await tdb.insert(messages).values(
      Array.from({ length: 25 }).map((_, index) => ({
        channelId: 1,
        userId: 1,
        content: `repeated haystack line ${index}`,
        metadata: null,
        createdAt: now + index
      }))
    );

    const result = await caller.messages.search({ query: 'haystack' });

    expect(result.messages.length).toBe(25);
    expect(result.truncated).toBe(false);
  });

  // a word in a link target or a tag is not something anyone reads
  test('should not match words that only appear in the markup', async () => {
    const { caller } = await initTest(1);

    await sendMessage(caller, {
      channelId: 1,
      content: '<p><a href="https://example.com/hiddenterm">a link</a></p>'
    });

    const result = await caller.messages.search({ query: 'hiddenterm' });

    expect(result.messages).toEqual([]);
    expect(result.truncated).toBe(false);
  });

  test('should match text with characters the html escapes', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: '<p>rock &amp; roll &lt;forever&gt;</p>'
    });

    const result = await caller.messages.search({ query: 'Rock & Roll <for' });

    expect(result.messages.map(({ id }) => id)).toEqual([messageId]);
    expect(result.messages[0]!.plainContent).toBe('rock & roll <forever>');
  });

  test('should match a phrase across formatting and line breaks', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: '<p>quick <strong>brown</strong></p><p>fox jumps</p>'
    });

    const result = await caller.messages.search({ query: 'quick brown fox' });

    expect(result.messages.map(({ id }) => id)).toEqual([messageId]);
  });

  test('should find a message by its new text after an edit, and not by the old', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: '<p>original wording</p>'
    });

    await caller.messages.edit({
      messageId,
      content: '<p>revised wording</p>'
    });

    const [before, after] = await Promise.all([
      caller.messages.search({ query: 'original' }),
      caller.messages.search({ query: 'revised' })
    ]);

    expect(before.messages).toEqual([]);
    expect(after.messages.map(({ id }) => id)).toEqual([messageId]);
  });

  test('should find a two character query, newest first', async () => {
    const { caller } = await initTest(1);

    const older = await sendMessage(caller, {
      channelId: 1,
      content: '<p>Qz older</p>'
    });
    const newer = await sendMessage(caller, {
      channelId: 1,
      content: '<p>also <strong>qZ</strong></p>'
    });

    await tdb
      .update(messages)
      .set({ createdAt: 1000 })
      .where(eq(messages.id, older));

    const result = await caller.messages.search({ query: 'qz' });

    expect(result.messages.map(({ id }) => id)).toEqual([newer, older]);
  });

  test('should accept a query up to 24 characters and refuse a longer one', async () => {
    const { caller } = await initTest(1);

    await expect(
      caller.messages.search({ query: 'x'.repeat(24) })
    ).resolves.toMatchObject({ messages: [] });
    await expect(
      caller.messages.search({ query: 'x'.repeat(25) })
    ).rejects.toThrow();
  });

  // a hundred newer messages match the html only in a link target. they used
  // to fill the whole fetch and hide the one real match behind them
  test('should keep looking past messages that only match in markup', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: '<p>the hiddenterm is here</p>'
    });

    const now = Date.now();

    await tdb.insert(messages).values(
      Array.from({ length: 100 }).map((_, index) => ({
        channelId: 1,
        userId: 1,
        content: `<p><a href="https://example.com/hiddenterm">link ${index}</a></p>`,
        metadata: null,
        createdAt: now + 1000 + index
      }))
    );

    const result = await caller.messages.search({ query: 'hiddenterm' });

    expect(result.messages.map(({ id }) => id)).toEqual([messageId]);
    expect(result.truncated).toBe(false);
  });

  test.each([25, 26])(
    'checks file search truncation for %i matches',
    async (total) => {
      const { caller } = await initTest(1);

      const messageId = await sendMessage(caller, {
        channelId: 1,
        content: 'nothing here matches the term'
      });

      const now = Date.now();

      // one message carrying the whole file limit, so the flag can only come from the file
      // condition and not from either of the message ones
      for (let i = 0; i < total; i++) {
        const [file] = await tdb
          .insert(files)
          .values({
            name: `bundle-${now}-${i}.zip`,
            originalName: `manylimitfile-${i}.zip`,
            md5: `bundle-md5-${now}-${i}`,
            userId: 1,
            size: 16,
            mimeType: 'application/zip',
            extension: 'zip',
            createdAt: now
          })
          .returning();

        await tdb
          .insert(messageFiles)
          .values({ messageId, fileId: file!.id, createdAt: now });
      }

      const result = await caller.messages.search({ query: 'manylimitfile' });

      expect(result.messages.length).toBe(0);
      expect(result.files.length).toBe(25);
      expect(result.truncated).toBe(total > 25);
    }
  );

  test('should match non ascii messages and file names regardless of case', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Отчёт за МАРТ готов',
      files: []
    });

    const now = Date.now();

    const [insertedFile] = await tdb
      .insert(files)
      .values({
        name: `report-${now}.txt`,
        originalName: 'Отчёт за март.txt',
        md5: `report-md5-${now}`,
        userId: 1,
        size: 64,
        mimeType: 'text/plain',
        extension: 'txt',
        createdAt: now
      })
      .returning({ id: files.id });

    await tdb.insert(messageFiles).values({
      messageId,
      fileId: insertedFile!.id,
      createdAt: now
    });

    for (const query of ['отчёт', 'ОТЧЁТ', 'март']) {
      const result = await caller.messages.search({ query });

      expect(result.messages.map((message) => message.id)).toEqual([messageId]);
      expect(result.files.map((item) => item.file.id)).toEqual([
        insertedFile!.id
      ]);
    }
  });

  test('should treat glob wildcards in the query literally', async () => {
    const { caller } = await initTest(1);

    const literalMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'wild a*b?c[d] card',
      files: []
    });

    await caller.messages.send({
      channelId: 1,
      content: 'wild axxbycd card',
      files: []
    });

    const result = await caller.messages.search({ query: 'a*b?c[d]' });

    expect(result.messages.map((message) => message.id)).toEqual([
      literalMessageId
    ]);
  });

  test('should throw when search is disabled on server', async () => {
    const { caller } = await initTest(1);

    await tdb.update(settings).set({ enableSearch: false }).execute();

    await expect(
      caller.messages.search({
        query: 'any query'
      })
    ).rejects.toThrow('Search is disabled on this server');
  });

  test('should get pinned messages from channel', async () => {
    const { caller } = await initTest();

    const firstMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Pinned message 1',
      files: []
    });

    const secondMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Not pinned message',
      files: []
    });

    const thirdMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Pinned message 2',
      files: []
    });

    await caller.messages.setPinned({
      messageId: firstMessageId,
      pinned: true
    });
    await caller.messages.setPinned({
      messageId: thirdMessageId,
      pinned: true
    });

    const pinnedMessages = await caller.messages.getPinned({ channelId: 1 });

    expect(Array.isArray(pinnedMessages)).toBe(true);
    expect(pinnedMessages.length).toBe(2);
    expect(pinnedMessages.every((message) => message.pinned)).toBe(true);
    expect(
      pinnedMessages.find((message) => message.id === secondMessageId)
    ).toBe(undefined);
  });

  test('should throw when user lacks channel permissions (getPinned)', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    await caller1.channels.update({
      channelId: 1,
      name: 'General',
      topic: 'General text channel',
      private: true
    });

    await caller1.channels.updatePermissions({
      channelId: 1,
      roleId: 2,
      permissions: [ChannelPermission.SEND_MESSAGES]
    });

    await expect(
      caller2.messages.getPinned({
        channelId: 1
      })
    ).rejects.toThrow('Insufficient channel permissions');
  });

  test('should edit own message', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Original content',
      files: []
    });

    const messagesBefore = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messagesBefore.messages[0]!.id;

    await caller.messages.edit({
      messageId,
      content: 'Edited content'
    });

    const messagesAfter = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const editedMessage = messagesAfter.messages.find(
      (m) => m.id === messageId
    );

    expect(editedMessage).toBeDefined();
    expect(editedMessage!.content).toBe('Edited content');
    expect(editedMessage!.updatedAt).toBeDefined();
    expect(editedMessage!.updatedAt).not.toBeNull();
  });

  test('should allow admin to edit any message', async () => {
    const { caller: caller2 } = await initTest(2);
    const { caller: caller1 } = await initTest(1);

    await caller2.messages.send({
      channelId: 1,
      content: 'User 2 message',
      files: []
    });

    const messages = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await caller1.messages.edit({
      messageId,
      content: 'Edited by admin'
    });

    const messagesAfter = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const editedMessage = messagesAfter.messages.find(
      (m) => m.id === messageId
    );

    expect(editedMessage!.content).toBe('Edited by admin');
  });

  test('should delete own message', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Message to delete',
      files: []
    });

    const messagesBefore = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messagesBefore.messages[0]!.id;
    const messageCountBefore = messagesBefore.messages.length;

    await caller.messages.delete({
      messageId
    });

    const messagesAfter = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    expect(
      messagesAfter.messages.find((m) => m.id === messageId)
    ).toBeUndefined();
    expect(messagesAfter.messages.length).toBe(messageCountBefore - 1);
  });

  test('should allow admin to delete any message', async () => {
    const { caller: caller2 } = await initTest(2);
    const { caller: caller1 } = await initTest(1);

    await caller2.messages.send({
      channelId: 1,
      content: 'User 2 message to delete',
      files: []
    });

    const messages = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await caller1.messages.delete({
      messageId
    });

    const messagesAfter = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    expect(
      messagesAfter.messages.find((m) => m.id === messageId)
    ).toBeUndefined();
  });

  test('should not create a message when saving its files fails', async () => {
    const { caller } = await initTest();

    const before = await tdb.select().from(messages);

    // no temp file with this id exists, so saveFile rejects
    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'this should not survive',
        files: ['missing-temp-file-id']
      })
    ).rejects.toThrow();

    const after = await tdb.select().from(messages);

    expect(after.length).toBe(before.length);
    expect(after.some((m) => m.content?.includes('should not survive'))).toBe(
      false
    );
  });

  test('should not skip messages that share a millisecond across a page boundary', async () => {
    const { caller } = await initTest();

    const now = Date.now();
    const inserted = await tdb
      .insert(messages)
      .values(
        Array.from({ length: 6 }, (_, i) => ({
          channelId: 1,
          userId: 1,
          content: `same millisecond ${i}`,
          // identical createdAt, so the cursor cannot separate them on time
          createdAt: now
        }))
      )
      .returning();

    const seen = new Set<number>();
    let cursor = null as { createdAt: number; id: number } | null;

    // two pages of two, straight through the identical timestamps
    for (let page = 0; page < 3; page++) {
      const result = await caller.messages.get({
        channelId: 1,
        cursor,
        limit: 2
      });

      result.messages.forEach((m) => seen.add(m.id));

      cursor = result.nextCursor;

      if (!cursor) break;
    }

    const missed = inserted.filter((m) => !seen.has(m.id));

    expect(missed.length).toBe(0);
  });

  test('should rate limit excessive thread fetches', async () => {
    const { caller } = await initTest();
    const { maxRequests } = getRateLimit();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Thread parent',
      files: []
    });

    for (let i = 0; i < maxRequests; i++) {
      await caller.messages.getThread({ parentMessageId: parentId });
    }

    await expect(
      caller.messages.getThread({ parentMessageId: parentId })
    ).rejects.toThrow('Too many requests');
  });

  test('should reject a negative page limit', async () => {
    const { caller } = await initTest();

    // sqlite reads a negative LIMIT as no limit at all, so this used to return
    // the whole channel
    await expect(
      caller.messages.get({ channelId: 1, limit: -2 })
    ).rejects.toThrow();

    await expect(
      caller.messages.getThread({ parentMessageId: 1, limit: -2 })
    ).rejects.toThrow();
  });

  test('should reject a page limit above the maximum', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.get({ channelId: 1, limit: 1_000_000 })
    ).rejects.toThrow();
  });

  test('should reject a non-integer page limit', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.get({ channelId: 1, limit: 10.5 })
    ).rejects.toThrow();
  });

  test('should accept a page limit at the maximum', async () => {
    const { caller } = await initTest();

    const result = await caller.messages.get({
      channelId: 1,
      limit: DEFAULT_MESSAGES_LIMIT
    });

    expect(result.messages).toBeDefined();
  });

  test('should reject a message longer than the maximum', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'a'.repeat(MESSAGE_MAX_LENGTH + 1),
        files: []
      })
    ).rejects.toThrow();
  });

  test('should accept a message exactly at the maximum', async () => {
    const { caller } = await initTest();

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'a'.repeat(MESSAGE_MAX_LENGTH),
      files: []
    });

    expect(messageId).toBeDefined();
  });

  test('should reject an edit longer than the maximum', async () => {
    const { caller } = await initTest();

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'short enough',
      files: []
    });

    await expect(
      caller.messages.edit({
        messageId,
        content: 'a'.repeat(MESSAGE_MAX_LENGTH + 1)
      })
    ).rejects.toThrow();
  });

  test('should throw when editing non-existing message', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.edit({
        messageId: 999999,
        content: 'Edited content'
      })
    ).rejects.toThrow('Message not found');
  });

  test('should throw when deleting non-existing message', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.delete({
        messageId: 999999
      })
    ).rejects.toThrow('Message not found');
  });

  test('should toggle reaction on message', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Message to react to',
      files: []
    });

    const messages = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await caller.messages.toggleReaction({
      messageId,
      emoji: '👍'
    });

    const messagesAfterAdd = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageWithReaction = messagesAfterAdd.messages.find(
      (m) => m.id === messageId
    );

    expect(messageWithReaction!.reactions).toBeDefined();
    expect(messageWithReaction!.reactions.length).toBe(1);
    expect(messageWithReaction!.reactions[0]!.emoji).toBe('👍');
    expect(messageWithReaction!.reactions[0]!.userId).toBe(1);

    await caller.messages.toggleReaction({
      messageId,
      emoji: '👍'
    });

    const messagesAfterRemove = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageWithoutReaction = messagesAfterRemove.messages.find(
      (m) => m.id === messageId
    );

    expect(messageWithoutReaction!.reactions.length).toBe(0);
  });

  test('should reject an oversized reaction emoji', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.toggleReaction({
        messageId: 1,
        emoji: 'a'.repeat(REACTION_EMOJI_MAX_LENGTH + 1)
      })
    ).rejects.toThrow();
  });

  test('should accept the shortcode the picker actually sends', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.toggleReaction({ messageId: 1, emoji: 'fox' })
    ).resolves.toBeUndefined();
  });

  test('should reject a reaction that is neither an emoji nor a shortcode', async () => {
    const { caller } = await initTest();

    // anything that could not have come from the picker: spaces, markup, punctuation. an
    // unknown but well-shaped shortcode is allowed through and renders as ':code:', which is
    // the price of not shipping the whole emoji table to the server
    for (const emoji of ['not an emoji', '<b>x</b>', 'Lol!', '../etc']) {
      await expect(
        caller.messages.toggleReaction({ messageId: 1, emoji })
      ).rejects.toThrow('Unknown emoji');
    }
  });

  test('should accept a multi codepoint unicode emoji', async () => {
    const { caller } = await initTest();

    await caller.messages.toggleReaction({
      messageId: 1,
      emoji: '👨‍👩‍👧‍👦'
    });

    const message = await caller.messages.getOne({ messageId: 1 });

    expect(message.reactions.some((r) => r.emoji === '👨‍👩‍👧‍👦')).toBe(true);
  });

  test('should still allow removing a reaction whose emoji is unknown', async () => {
    const { caller } = await initTest();

    await tdb.insert(messageReactions).values({
      messageId: 1,
      userId: 1,
      emoji: 'deleted-custom-emoji',
      fileId: null,
      createdAt: Date.now()
    });

    // the existence check only applies when adding, so a reaction survives its
    // custom emoji being deleted and can still be toggled off
    await caller.messages.toggleReaction({
      messageId: 1,
      emoji: 'deleted-custom-emoji'
    });

    const message = await caller.messages.getOne({ messageId: 1 });

    expect(
      message.reactions.some((r) => r.emoji === 'deleted-custom-emoji')
    ).toBe(false);
  });

  test('should allow multiple users to react to the same message', async () => {
    const { caller: caller1 } = await initTest(1);

    await caller1.messages.send({
      channelId: 1,
      content: 'Message for multiple reactions',
      files: []
    });

    const messages = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await caller1.messages.toggleReaction({
      messageId,
      emoji: '👍'
    });

    await caller1.messages.toggleReaction({
      messageId,
      emoji: '❤️'
    });

    const messagesAfter = await caller1.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageWithReactions = messagesAfter.messages.find(
      (m) => m.id === messageId
    );

    expect(messageWithReactions!.reactions.length).toBe(2);

    const emojis = messageWithReactions!.reactions.map((r) => r.emoji);

    expect(emojis).toContain('👍');
    expect(emojis).toContain('❤️');
  });

  test('should allow multiple different reactions on the same message', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Message for different reactions',
      files: []
    });

    const messages = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messages.messages[0]!.id;

    await caller.messages.toggleReaction({
      messageId,
      emoji: '👍'
    });

    await caller.messages.toggleReaction({
      messageId,
      emoji: '❤️'
    });

    await caller.messages.toggleReaction({
      messageId,
      emoji: '😂'
    });

    const messagesAfter = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageWithReactions = messagesAfter.messages.find(
      (m) => m.id === messageId
    );

    expect(messageWithReactions!.reactions.length).toBe(3);

    const emojis = messageWithReactions!.reactions.map((r) => r.emoji);

    expect(emojis).toContain('👍');
    expect(emojis).toContain('❤️');
    expect(emojis).toContain('😂');
  });

  test('should send multiple messages', async () => {
    const { caller } = await initTest();

    const messageCount = 5;
    const promises = [];

    for (let i = 0; i < messageCount; i++) {
      promises.push(
        caller.messages.send({
          channelId: 2,
          content: `Message ${i + 1}`,
          files: []
        })
      );
    }

    await Promise.all(promises);

    const messages = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    expect(messages.messages.length).toBe(messageCount);
  });

  test('should signal typing in channel', async () => {
    const { caller } = await initTest();

    await caller.messages.signalTyping({
      channelId: 1
    });
  });

  test('should throw when user lacks permissions (signalTyping)', async () => {
    const { caller } = await initTest(2);

    await tdb
      .delete(rolePermissions)
      .where(
        and(
          eq(rolePermissions.roleId, 2),
          eq(rolePermissions.permission, Permission.SEND_MESSAGES)
        )
      );

    await expect(
      caller.messages.signalTyping({
        channelId: 1
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should paginate messages with cursor', async () => {
    const { caller } = await initTest();

    // send 10 messages
    for (let i = 0; i < 10; i++) {
      await caller.messages.send({
        channelId: 1,
        content: `Message ${i + 1}`,
        files: []
      });
    }

    // get first page
    const firstPage = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 5
    });

    expect(firstPage.messages.length).toBe(5);
    expect(firstPage.nextCursor).toBeDefined();
    expect(firstPage.nextCursor).not.toBeNull();
    expect(firstPage.messages.map((message) => message.content)).toEqual([
      'Message 10',
      'Message 9',
      'Message 8',
      'Message 7',
      'Message 6'
    ]);

    // get second page
    const secondPage = await caller.messages.get({
      channelId: 1,
      cursor: firstPage.nextCursor,
      limit: 5
    });

    expect(secondPage.messages.map((message) => message.content)).toEqual([
      'Message 5',
      'Message 4',
      'Message 3',
      'Message 2',
      'Message 1'
    ]);

    // ensure no overlap between pages
    const firstPageIds = firstPage.messages.map((m) => m.id);
    const secondPageIds = secondPage.messages.map((m) => m.id);

    const intersection = firstPageIds.filter((id) =>
      secondPageIds.includes(id)
    );

    expect(intersection.length).toBe(0);
  });

  test('should return a window around targetMessageId, not everything since it', async () => {
    globalThis.disableRateLimiting = true;

    const { caller } = await initTest();

    const sentMessageIds: number[] = [];

    for (let i = 0; i < 10; i++) {
      sentMessageIds.push(
        await sendMessage(caller, {
          channelId: 2,
          content: `Message ${i + 1}`,
          files: []
        })
      );
    }

    // target the newest: nothing newer than it, so the window reaches the present
    const newestResult = await caller.messages.get({
      channelId: 2,
      cursor: null,
      targetMessageId: sentMessageIds[9]!,
      limit: 50
    });

    expect(newestResult.messages.length).toBe(10);
    expect(newestResult.hasNewer).toBe(false);
    expect(newestResult.nextCursor).toBeNull();

    // target the third: 7 newer + target + 2 older, all inside the limit
    const middleResult = await caller.messages.get({
      channelId: 2,
      cursor: null,
      targetMessageId: sentMessageIds[2]!,
      limit: 50
    });

    expect(middleResult.messages.length).toBe(10);
    expect(middleResult.hasNewer).toBe(false);
    expect(middleResult.messages.some((m) => m.id === sentMessageIds[2]!)).toBe(
      true
    );

    globalThis.disableRateLimiting = false;
  });

  test('should cap the newer half of a jump window at the requested limit', async () => {
    // this is 2.4. the newer half had no limit at all, so jumping to an old message returned
    // every root message since, joined with files, reactions and reply previews
    globalThis.disableRateLimiting = true;

    const { caller } = await initTest();

    const sentMessageIds: number[] = [];

    for (let i = 0; i < 30; i++) {
      sentMessageIds.push(
        await sendMessage(caller, {
          channelId: 2,
          content: `Message ${i + 1}`,
          files: []
        })
      );
    }

    const target = sentMessageIds[0]!;

    const result = await caller.messages.get({
      channelId: 2,
      cursor: null,
      targetMessageId: target,
      limit: 5
    });

    // 5 newer at most, plus the target itself, and no older exist below it
    expect(result.messages.length).toBeLessThanOrEqual(6);
    expect(result.hasNewer).toBe(true);
    expect(result.messages.some((m) => m.id === target)).toBe(true);

    globalThis.disableRateLimiting = false;
  });

  test('should page upward from a jump window using its own cursor', async () => {
    globalThis.disableRateLimiting = true;

    const { caller } = await initTest();

    const sentMessageIds: number[] = [];

    for (let i = 0; i < 40; i++) {
      sentMessageIds.push(
        await sendMessage(caller, {
          channelId: 2,
          content: `Message ${i + 1}`,
          files: []
        })
      );
    }

    // target near the top so more than the 20 context messages sit below it
    const result = await caller.messages.get({
      channelId: 2,
      cursor: null,
      targetMessageId: sentMessageIds[35]!,
      limit: 50
    });

    expect(result.nextCursor).not.toBeNull();

    const olderPage = await caller.messages.get({
      channelId: 2,
      cursor: result.nextCursor,
      limit: 50
    });

    const windowIds = new Set(result.messages.map((m) => m.id));

    expect(olderPage.messages.length).toBeGreaterThan(0);
    expect(olderPage.messages.every((m) => !windowIds.has(m.id))).toBe(true);

    globalThis.disableRateLimiting = false;
  });

  test('should throw when targetMessageId is not in channel', async () => {
    const { caller } = await initTest();

    const messageInChannelOne = await sendMessage(caller, {
      channelId: 1,
      content: 'Message in channel 1',
      files: []
    });

    await expect(
      caller.messages.get({
        channelId: 2,
        cursor: null,
        targetMessageId: messageInChannelOne,
        limit: 50
      })
    ).rejects.toThrow('Target message not found');
  });

  test('should return empty messages for empty channel', async () => {
    const { caller } = await initTest();

    const messages = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    expect(messages.messages).toBeDefined();
    expect(Array.isArray(messages.messages)).toBe(true);
    expect(messages.nextCursor).toBeNull();
  });

  test('should send message with empty files array', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Message without files',
      files: []
    });

    const messages = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const sentMessage = messages.messages[0];

    expect(sentMessage!.content).toBe('Message without files');
    expect(sentMessage!.files).toBeDefined();
    expect(sentMessage!.files.length).toBe(0);
  });

  test('should reject a message with more files than the configured maximum', async () => {
    const { caller, mockedToken } = await initTest();

    await tdb
      .update(settings)
      .set({
        storageMaxFilesPerMessage: 2
      })
      .execute();

    const file1 = new File(['file one'], 'one.txt', { type: 'text/plain' });
    const file2 = new File(['file two'], 'two.txt', { type: 'text/plain' });
    const file3 = new File(['file three'], 'three.txt', { type: 'text/plain' });

    const response1 = await uploadFile(file1, mockedToken);
    const response2 = await uploadFile(file2, mockedToken);
    const response3 = await uploadFile(file3, mockedToken);

    const temp1 = (await response1.json()) as { id: string };
    const temp2 = (await response2.json()) as { id: string };
    const temp3 = (await response3.json()) as { id: string };

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'Message with too many attachments',
        files: [temp1.id, temp2.id, temp3.id]
      })
    ).rejects.toThrow('You can attach at most 2 file(s) per message.');
  });

  test('should accept a message with exactly the configured maximum files', async () => {
    const { caller, mockedToken } = await initTest();

    await tdb.update(settings).set({ storageMaxFilesPerMessage: 2 }).execute();

    const response1 = await uploadFile(
      new File(['file one'], 'one.txt', { type: 'text/plain' }),
      mockedToken
    );
    const response2 = await uploadFile(
      new File(['file two'], 'two.txt', { type: 'text/plain' }),
      mockedToken
    );

    const temp1 = (await response1.json()) as { id: string };
    const temp2 = (await response2.json()) as { id: string };

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Message at the attachment limit',
      files: [temp1.id, temp2.id]
    });

    const page = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const sentMessage = page.messages.find((m) => m.id === messageId);

    expect(sentMessage!.files.length).toBe(2);
  });

  test('should reject any attachment when max files per message is 0', async () => {
    const { caller, mockedToken } = await initTest();

    await tdb.update(settings).set({ storageMaxFilesPerMessage: 0 }).execute();

    const response = await uploadFile(
      new File(['file one'], 'one.txt', { type: 'text/plain' }),
      mockedToken
    );
    const temp = (await response.json()) as { id: string };

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'Message with attachments disabled',
        files: [temp.id]
      })
    ).rejects.toThrow('You can attach at most 0 file(s) per message.');
  });

  test('should update message updatedAt timestamp on edit', async () => {
    const { caller } = await initTest();

    await caller.messages.send({
      channelId: 1,
      content: 'Original message',
      files: []
    });

    const messagesBefore = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const messageId = messagesBefore.messages[0]!.id;
    const originalUpdatedAt = messagesBefore.messages[0]!.updatedAt;

    await Bun.sleep(10);

    await caller.messages.edit({
      messageId,
      content: 'Edited message'
    });

    const messagesAfter = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const editedMessage = messagesAfter.messages.find(
      (m) => m.id === messageId
    );

    expect(editedMessage!.updatedAt).toBeDefined();
    expect(editedMessage!.updatedAt).not.toBe(originalUpdatedAt);
    expect(editedMessage!.updatedAt).toBeGreaterThan(
      originalUpdatedAt ?? editedMessage!.createdAt
    );
  });

  test('should rate limit excessive send message attempts', async () => {
    const { caller } = await initTest(1);

    for (let i = 0; i < 15; i++) {
      await caller.messages.send({
        channelId: 1,
        content: `Message ${i}`,
        files: []
      });
    }

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'One too many',
        files: []
      })
    ).rejects.toThrow('Too many requests. Please try again shortly.');
  });

  test('should rate limit excessive edit message attempts', async () => {
    const { caller } = await initTest(1);

    const messageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Message to edit',
      files: []
    });

    for (let i = 0; i < 15; i++) {
      await caller.messages.edit({
        messageId,
        content: `Edit ${i}`
      });
    }

    await expect(
      caller.messages.edit({
        messageId,
        content: 'One too many'
      })
    ).rejects.toThrow('Too many requests. Please try again shortly.');
  });

  test('should send a thread reply to a root message', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Parent message',
      files: []
    });

    await caller.messages.send({
      channelId: 1,
      content: 'Thread reply',
      files: [],
      parentMessageId: parentId
    });

    const thread = await caller.messages.getThread({
      parentMessageId: parentId,
      cursor: null,
      limit: 50
    });

    expect(thread.messages.length).toBe(1);
    expect(thread.messages[0]!.content).toBe('Thread reply');
    expect(thread.messages[0]!.parentMessageId).toBe(parentId);
  });

  test('should send an inline reply and include reply preview', async () => {
    const { caller } = await initTest();

    const targetMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Original message',
      files: []
    });

    const inlineReplyId = await sendMessage(caller, {
      channelId: 1,
      content: 'Inline reply',
      files: [],
      replyToMessageId: targetMessageId
    });

    const channelMessages = await caller.messages.get({
      channelId: 1,
      cursor: null,
      limit: 50
    });

    const inlineReply = channelMessages.messages.find(
      (m) => m.id === inlineReplyId
    );

    expect(inlineReply).toBeDefined();
    expect(inlineReply!.replyToMessageId).toBe(targetMessageId);
    expect(inlineReply!.replyTo).toBeDefined();
    expect(inlineReply!.replyTo!.id).toBe(targetMessageId);
    expect(inlineReply!.replyTo!.content).toBe('Original message');
  });

  test('should throw when sending an inline reply to a non-existing target', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'Inline reply',
        files: [],
        replyToMessageId: 999999
      })
    ).rejects.toThrow('Reply target message not found');
  });

  test('should throw when sending an inline reply to a message in a different channel', async () => {
    const { caller } = await initTest();

    const targetMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Message in channel 1',
      files: []
    });

    await expect(
      caller.messages.send({
        channelId: 2,
        content: 'Inline reply targeting wrong channel',
        files: [],
        replyToMessageId: targetMessageId
      })
    ).rejects.toThrow('Reply target message must be in the same channel');
  });

  test('should clear inline reply reference when target message is deleted', async () => {
    const { caller } = await initTest();

    const targetMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Soon deleted',
      files: []
    });

    const inlineReplyId = await sendMessage(caller, {
      channelId: 1,
      content: 'Reply to deleted message',
      files: [],
      replyToMessageId: targetMessageId
    });

    await caller.messages.delete({ messageId: targetMessageId });

    const inlineReply = await caller.messages.getOne({
      messageId: inlineReplyId
    });

    expect(inlineReply.replyToMessageId).toBeNull();
    expect(inlineReply.replyTo).toBeNull();
  });

  test('should clear replyToMessageId for multiple messages referencing the deleted message', async () => {
    const { caller } = await initTest();

    const targetMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Widely replied-to message',
      files: []
    });

    const [reply1Id, reply2Id, reply3Id] = await Promise.all([
      caller.messages.send({
        channelId: 1,
        content: 'First reply',
        files: [],
        replyToMessageId: targetMessageId
      }),
      caller.messages.send({
        channelId: 1,
        content: 'Second reply',
        files: [],
        replyToMessageId: targetMessageId
      }),
      caller.messages.send({
        channelId: 1,
        content: 'Third reply',
        files: [],
        replyToMessageId: targetMessageId
      })
    ]);

    await caller.messages.delete({ messageId: targetMessageId });

    const [reply1, reply2, reply3] = await Promise.all([
      caller.messages.getOne({ messageId: reply1Id! }),
      caller.messages.getOne({ messageId: reply2Id! }),
      caller.messages.getOne({ messageId: reply3Id! })
    ]);

    expect(reply1.replyToMessageId).toBeNull();
    expect(reply2.replyToMessageId).toBeNull();
    expect(reply3.replyToMessageId).toBeNull();
    expect(reply1.replyTo).toBeNull();
    expect(reply2.replyTo).toBeNull();
    expect(reply3.replyTo).toBeNull();
  });

  test('should not affect messages with no reply reference when a message is deleted', async () => {
    const { caller } = await initTest();

    const targetMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Message to delete',
      files: []
    });

    const unrelatedMessageId = await sendMessage(caller, {
      channelId: 1,
      content: 'Unrelated message',
      files: []
    });

    await caller.messages.delete({ messageId: targetMessageId });

    const unrelated = await caller.messages.getOne({
      messageId: unrelatedMessageId
    });

    expect(unrelated.replyToMessageId).toBeNull();
    expect(unrelated.content).toBe('Unrelated message');
  });

  test('should not include thread replies in channel messages', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 2,
      content: 'Root message',
      files: []
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Reply 1',
      files: [],
      parentMessageId: parentId
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Reply 2',
      files: [],
      parentMessageId: parentId
    });

    const channelMessages = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    // only the root message should appear, not the replies
    expect(channelMessages.messages.length).toBe(1);
    expect(channelMessages.messages[0]!.content).toBe('Root message');
  });

  test('should include reply count on root messages', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 2,
      content: 'Root with replies',
      files: []
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Reply 1',
      files: [],
      parentMessageId: parentId
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Reply 2',
      files: [],
      parentMessageId: parentId
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Reply 3',
      files: [],
      parentMessageId: parentId
    });

    const channelMessages = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    const rootMessage = channelMessages.messages.find((m) => m.id === parentId);

    expect(rootMessage).toBeDefined();
    expect(rootMessage!.replyCount).toBe(3);
  });

  test('should return empty thread for message with no replies', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'No replies here',
      files: []
    });

    const thread = await caller.messages.getThread({
      parentMessageId: parentId,
      cursor: null,
      limit: 50
    });

    expect(thread.messages.length).toBe(0);
    expect(thread.nextCursor).toBeNull();
  });

  test('should throw when sending a reply to a non-existing parent', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'Orphan reply',
        files: [],
        parentMessageId: 999999
      })
    ).rejects.toThrow('Parent message not found');
  });

  test('should throw when sending a reply to a message in a different channel', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Message in channel 1',
      files: []
    });

    await expect(
      caller.messages.send({
        channelId: 2,
        content: 'Reply targeting wrong channel',
        files: [],
        parentMessageId: parentId
      })
    ).rejects.toThrow('Parent message must be in the same channel');
  });

  test('should throw when replying to a thread reply (nested threads)', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Root message',
      files: []
    });

    const replyId = await sendMessage(caller, {
      channelId: 1,
      content: 'First-level reply',
      files: [],
      parentMessageId: parentId
    });

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'Nested reply attempt',
        files: [],
        parentMessageId: replyId
      })
    ).rejects.toThrow(
      'Cannot reply to a thread reply. Threads are only one level deep.'
    );
  });

  test('should throw when getting thread for non-existing parent', async () => {
    const { caller } = await initTest();

    await expect(
      caller.messages.getThread({
        parentMessageId: 999999,
        cursor: null,
        limit: 50
      })
    ).rejects.toThrow('Parent message not found');
  });

  test('should throw when getting thread for a reply message', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Root message',
      files: []
    });

    const replyId = await sendMessage(caller, {
      channelId: 1,
      content: 'Reply message',
      files: [],
      parentMessageId: parentId
    });

    await expect(
      caller.messages.getThread({
        parentMessageId: replyId,
        cursor: null,
        limit: 50
      })
    ).rejects.toThrow('Cannot get thread for a reply message');
  });

  test('should paginate thread messages from the newest reply backwards', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Root for pagination',
      files: []
    });

    for (let i = 0; i < 10; i++) {
      await caller.messages.send({
        channelId: 1,
        content: `Thread reply ${i + 1}`,
        files: [],
        parentMessageId: parentId
      });
    }

    const firstPage = await caller.messages.getThread({
      parentMessageId: parentId,
      cursor: null,
      limit: 5
    });

    expect(firstPage.messages.length).toBe(5);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(firstPage.messages.map((message) => message.content)).toEqual([
      'Thread reply 10',
      'Thread reply 9',
      'Thread reply 8',
      'Thread reply 7',
      'Thread reply 6'
    ]);

    const secondPage = await caller.messages.getThread({
      parentMessageId: parentId,
      cursor: firstPage.nextCursor,
      limit: 5
    });

    expect(secondPage.messages.map((message) => message.content)).toEqual([
      'Thread reply 5',
      'Thread reply 4',
      'Thread reply 3',
      'Thread reply 2',
      'Thread reply 1'
    ]);

    // no overlap between pages
    const firstPageIds = firstPage.messages.map((m) => m.id);
    const secondPageIds = secondPage.messages.map((m) => m.id);
    const intersection = firstPageIds.filter((id) =>
      secondPageIds.includes(id)
    );

    expect(intersection.length).toBe(0);
  });

  test('should return thread messages newest first, like channel messages', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Root message',
      files: []
    });

    for (let i = 0; i < 3; i++) {
      await caller.messages.send({
        channelId: 1,
        content: `Reply ${i + 1}`,
        files: [],
        parentMessageId: parentId
      });
    }

    const thread = await caller.messages.getThread({
      parentMessageId: parentId,
      cursor: null,
      limit: 50
    });

    expect(thread.messages.length).toBe(3);

    for (let i = 1; i < thread.messages.length; i++) {
      expect(thread.messages[i]!.createdAt).toBeLessThanOrEqual(
        thread.messages[i - 1]!.createdAt
      );
    }
  });

  test('should delete a thread reply', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 1,
      content: 'Root message',
      files: []
    });

    const replyId = await sendMessage(caller, {
      channelId: 1,
      content: 'Reply to delete',
      files: [],
      parentMessageId: parentId
    });

    await caller.messages.delete({ messageId: replyId });

    const thread = await caller.messages.getThread({
      parentMessageId: parentId,
      cursor: null,
      limit: 50
    });

    expect(thread.messages.find((m) => m.id === replyId)).toBeUndefined();
  });

  test('should update reply count after deleting a thread reply', async () => {
    const { caller } = await initTest();

    const parentId = await sendMessage(caller, {
      channelId: 2,
      content: 'Root message',
      files: []
    });

    const replyId = await sendMessage(caller, {
      channelId: 2,
      content: 'Reply 1',
      files: [],
      parentMessageId: parentId
    });

    await caller.messages.send({
      channelId: 2,
      content: 'Reply 2',
      files: [],
      parentMessageId: parentId
    });

    // should start with 2 replies
    let channelMessages = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    expect(
      channelMessages.messages.find((m) => m.id === parentId)!.replyCount
    ).toBe(2);

    // delete one reply
    await caller.messages.delete({ messageId: replyId });

    channelMessages = await caller.messages.get({
      channelId: 2,
      cursor: null,
      limit: 50
    });

    expect(
      channelMessages.messages.find((m) => m.id === parentId)!.replyCount
    ).toBe(1);
  });

  test('should reject file attachments in direct messages when disabled', async () => {
    const { caller: caller1, mockedToken } = await initTest(1);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await tdb
      .update(settings)
      .set({
        storageFileSharingInDirectMessages: false
      })
      .execute();

    const file = new File(['dm attachment'], 'dm.txt', {
      type: 'text/plain'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploaded = (await uploadResponse.json()) as { id: string };

    await expect(
      caller1.messages.send({
        channelId,
        content: 'hello with file',
        files: [uploaded.id]
      })
    ).rejects.toThrow(
      'File sharing in direct messages is disabled on this server'
    );
  });

  test('should reject sending and fetching direct messages when dms are disabled', async () => {
    const { caller: caller1 } = await initTest(1);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await tdb
      .update(settings)
      .set({
        directMessagesEnabled: false
      })
      .execute();

    await expect(
      caller1.messages.send({
        channelId,
        content: 'blocked dm',
        files: []
      })
    ).rejects.toThrow('Direct messages are disabled on this server');

    await expect(
      caller1.messages.get({
        channelId,
        cursor: null,
        limit: 50
      })
    ).rejects.toThrow('Direct messages are disabled on this server');
  });

  test('should throw when non-participant tries to fetch direct messages', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller3 } = await initTest(3);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await expect(
      caller3.messages.get({
        channelId,
        cursor: null,
        limit: 50
      })
    ).rejects.toThrow('You are not a participant in this DM channel');
  });

  test('should throw when non-participant tries to send message in direct messages', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller3 } = await initTest(3);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await expect(
      caller3.messages.send({
        channelId,
        content: 'Intruding DM',
        files: []
      })
    ).rejects.toThrow('Insufficient channel permissions');
  });

  test('should throw when non-participant tries to signal typing in direct messages', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller3 } = await initTest(3);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await expect(
      caller3.messages.signalTyping({
        channelId
      })
    ).rejects.toThrow('You are not a participant in this DM channel');
  });

  test('should send a message in direct messages', async () => {
    const { caller: caller1 } = await initTest(3);
    const { caller: caller2 } = await initTest(4);

    const messagesBefore = await caller2.messages.get({
      channelId: 3, // DM channel between user 3 and 4
      cursor: null,
      limit: 50
    });

    await caller1.messages.send({
      channelId: 3, // DM channel between user 3 and 4
      content: 'Hello in DM',
      files: []
    });

    const messagesAfter = await caller2.messages.get({
      channelId: 3, // DM channel between user 3 and 4
      cursor: null,
      limit: 50
    });

    expect(messagesBefore.messages.length).toBe(1); // first dm is already mocked
    expect(messagesAfter.messages.length).toBe(2);
    expect(messagesAfter.messages[0]!.content).toBe('Hello in DM');
  });

  test('should throw when non-participant tries to pin a DM message', async () => {
    // User 1 is not a participant in DM channel 3 (message id 2 is from seed)
    const { caller } = await initTest(1);

    await expect(
      caller.messages.setPinned({ messageId: 2, pinned: true })
    ).rejects.toThrow('You are not a participant in this DM channel');
  });

  test('should throw when pinning a DM message with DMs disabled', async () => {
    const { caller } = await initTest(3);

    // give user 3 PIN_MESSAGES permission via their default role
    await tdb.insert(rolePermissions).values({
      roleId: 2,
      permission: Permission.PIN_MESSAGES,
      createdAt: Date.now()
    });

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(
      caller.messages.setPinned({ messageId: 2, pinned: true })
    ).rejects.toThrow('Direct messages are disabled on this server');
  });

  test('should throw when fetching pinned DM messages as non-participant', async () => {
    const { caller } = await initTest(1);

    await expect(caller.messages.getPinned({ channelId: 3 })).rejects.toThrow(
      'You are not a participant in this DM channel'
    );
  });

  test('should throw when fetching pinned DM messages with DMs disabled', async () => {
    const { caller } = await initTest(3);

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(caller.messages.getPinned({ channelId: 3 })).rejects.toThrow(
      'Direct messages are disabled on this server'
    );
  });

  test('should throw when fetching a single DM message with DMs disabled', async () => {
    const { caller } = await initTest(3);

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(caller.messages.getOne({ messageId: 2 })).rejects.toThrow(
      'Direct messages are disabled on this server'
    );
  });

  test('should throw when editing a DM message with DMs disabled', async () => {
    const { caller } = await initTest(3);

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(
      caller.messages.edit({ messageId: 2, content: 'edited' })
    ).rejects.toThrow('Direct messages are disabled on this server');
  });

  test('should throw when deleting a DM message with DMs disabled', async () => {
    const { caller } = await initTest(3);

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(caller.messages.delete({ messageId: 2 })).rejects.toThrow(
      'Direct messages are disabled on this server'
    );
  });

  test('should throw when reacting to a DM message with DMs disabled', async () => {
    const { caller } = await initTest(3);

    // give user 3 REACT_TO_MESSAGES permission via their default role
    await tdb.insert(rolePermissions).values({
      roleId: 2,
      permission: Permission.REACT_TO_MESSAGES,
      createdAt: Date.now()
    });

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(
      caller.messages.toggleReaction({ messageId: 2, emoji: '👍' })
    ).rejects.toThrow('Direct messages are disabled on this server');
  });

  test('should throw when fetching DM thread messages with DMs disabled', async () => {
    const { caller: callerA } = await initTest(3);

    // create a thread reply in the DM channel first
    await callerA.messages.send({
      channelId: 3,
      content: 'Thread reply in DM',
      files: [],
      parentMessageId: 2
    });

    await tdb.update(settings).set({ directMessagesEnabled: false }).execute();

    await expect(
      callerA.messages.getThread({
        parentMessageId: 2,
        cursor: null,
        limit: 50
      })
    ).rejects.toThrow('Direct messages are disabled on this server');
  });

  test('should throw when fetching thread messages without VIEW_CHANNEL on private non-DM channel', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    // make channel 1 private and deny VIEW_CHANNEL for role 2
    await caller1.channels.update({
      channelId: 1,
      name: 'General',
      topic: 'General text channel',
      private: true
    });

    await caller1.channels.updatePermissions({
      channelId: 1,
      roleId: 2,
      permissions: [ChannelPermission.SEND_MESSAGES]
    });

    // user 1 sends a root message and a thread reply
    const parentId = await sendMessage(caller1, {
      channelId: 1,
      content: 'Root for thread perm test',
      files: []
    });

    await caller1.messages.send({
      channelId: 1,
      content: 'Thread reply',
      files: [],
      parentMessageId: parentId
    });

    // user 2 should not be able to read the thread
    await expect(
      caller2.messages.getThread({
        parentMessageId: parentId,
        cursor: null,
        limit: 50
      })
    ).rejects.toThrow('Insufficient channel permissions');
  });

  test('should reject file attachments in DMs when file uploads are globally disabled', async () => {
    const { caller: caller1, mockedToken } = await initTest(1);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    // upload file while uploads are still enabled
    const file = new File(['dm attachment'], 'dm.txt', {
      type: 'text/plain'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploaded = (await uploadResponse.json()) as { id: string };

    // disable uploads but keep DM file sharing enabled
    await tdb
      .update(settings)
      .set({
        storageUploadEnabled: false,
        storageFileSharingInDirectMessages: true
      })
      .execute();

    await expect(
      caller1.messages.send({
        channelId,
        content: 'hello with file',
        files: [uploaded.id]
      })
    ).rejects.toThrow('File uploads are disabled on this server');
  });

  test('should reject file attachments in regular channels when file uploads are globally disabled', async () => {
    const { caller, mockedToken } = await initTest(1);

    // upload file while uploads are still enabled
    const file = new File(['test file'], 'test.txt', {
      type: 'text/plain'
    });

    const uploadResponse = await uploadFile(file, mockedToken);
    const uploaded = (await uploadResponse.json()) as { id: string };

    // disable uploads globally
    await tdb.update(settings).set({ storageUploadEnabled: false }).execute();

    await expect(
      caller.messages.send({
        channelId: 1,
        content: 'hello with file',
        files: [uploaded.id]
      })
    ).rejects.toThrow('File uploads are disabled on this server');
  });

  describe('file expiration', () => {
    const getLifetimes = async (messageId: number) => {
      const rows = await tdb
        .select({
          createdAt: messages.createdAt,
          expiresAt: files.expiresAt
        })
        .from(messageFiles)
        .innerJoin(messages, eq(messages.id, messageFiles.messageId))
        .innerJoin(files, eq(files.id, messageFiles.fileId))
        .where(eq(messageFiles.messageId, messageId));

      return rows.map(({ createdAt, expiresAt }) =>
        expiresAt === null ? null : expiresAt - createdAt
      );
    };

    const setDefaultExpiration = async (
      storageFileExpirationSeconds: number | null
    ) => tdb.update(settings).set({ storageFileExpirationSeconds });

    test.each([60, 31_536_000, 3_153_600_000])(
      'should expire every file %d seconds after the message',
      async (fileExpirationSeconds) => {
        const messageId = await sendFiles({ fileExpirationSeconds });
        const lifetime = fileExpirationSeconds * 1000;

        expect(await getLifetimes(messageId)).toEqual([lifetime, lifetime]);
      }
    );

    test.each([
      [59, 'expected number to be >=60'],
      [0, 'expected number to be >=60'],
      [-1, 'expected number to be >=60'],
      [60.5, 'expected int'],
      [3_153_600_001, 'expected number to be <=3153600000']
    ])(
      'should reject an expiration of %d seconds',
      async (fileExpirationSeconds, expectedMessage) => {
        const messageCount = await tdb.$count(messages);

        await expect(sendFiles({ fileExpirationSeconds })).rejects.toThrow(
          expectedMessage
        );

        expect(await tdb.$count(messages)).toBe(messageCount);
      }
    );

    test('should use the server default when no expiration is sent', async () => {
      await setDefaultExpiration(3600);

      const messageId = await sendFiles();

      expect(await getLifetimes(messageId)).toEqual([3_600_000, 3_600_000]);
    });

    test('should never expire when the server default is null', async () => {
      await setDefaultExpiration(null);

      const messageId = await sendFiles();

      expect(await getLifetimes(messageId)).toEqual([null, null]);
    });

    test('should let the sender override the server default', async () => {
      await setDefaultExpiration(3600);

      const permanentId = await sendFiles({ fileExpirationSeconds: null });
      const shorterId = await sendFiles({ fileExpirationSeconds: 60 });

      expect(await getLifetimes(permanentId)).toEqual([null, null]);
      expect(await getLifetimes(shorterId)).toEqual([60_000, 60_000]);

      await setDefaultExpiration(null);

      const expiringId = await sendFiles({ fileExpirationSeconds: 60 });

      expect(await getLifetimes(expiringId)).toEqual([60_000, 60_000]);
    });

    test('should expire files in threads and direct messages', async () => {
      const { caller } = await initTest();
      const { channelId } = await caller.dms.open({ userId: 2 });

      const replyId = await sendFiles({
        parentMessageId: 1,
        fileExpirationSeconds: 60
      });
      const directMessageId = await sendFiles({
        channelId,
        fileExpirationSeconds: 60
      });

      expect(await getLifetimes(replyId)).toEqual([60_000, 60_000]);
      expect(await getLifetimes(directMessageId)).toEqual([60_000, 60_000]);
    });

    test('should ignore the expiration of a message without files', async () => {
      const { caller } = await initTest();

      const messageId = await sendMessage(caller, {
        channelId: 1,
        content: 'Only text',
        files: [],
        fileExpirationSeconds: 60
      });

      const message = await caller.messages.getOne({ messageId });

      expect(message.files).toEqual([]);
      expect(message.filesExpired).toBe(false);
      expect(await tdb.$count(files, isNotNull(files.expiresAt))).toBe(0);
    });

    test('should not touch stored expirations when the server default changes', async () => {
      const expiringId = await sendFiles({ fileExpirationSeconds: 60 });
      const permanentId = await sendFiles({ fileExpirationSeconds: null });
      const { caller } = await initTest();

      await caller.others.updateSettings({ storageFileExpirationSeconds: 120 });

      expect(await getLifetimes(expiringId)).toEqual([60_000, 60_000]);
      expect(await getLifetimes(permanentId)).toEqual([null, null]);
    });
  });

  describe('message:created payload', () => {
    const listen = () => {
      const seen: EventPayloads['message:created'][] = [];

      const unregister = eventBus.register(
        'test-plugin',
        'message:created',
        (payload) => {
          seen.push(payload);
        }
      );

      return { seen, unregister };
    };

    test('should carry the thread parent and the attachments', async () => {
      const { caller, mockedToken } = await initTest();

      const response = await uploadFile(
        new File(['file one'], 'one.txt', { type: 'text/plain' }),
        mockedToken
      );
      const temp = (await response.json()) as { id: string };

      const { seen, unregister } = listen();

      const messageId = await sendMessage(caller, {
        channelId: 1,
        content: 'Thread reply with a file',
        files: [temp.id],
        parentMessageId: 1
      });

      await Bun.sleep(0);
      unregister();

      const attached = await tdb
        .select({ fileId: messageFiles.fileId })
        .from(messageFiles)
        .where(eq(messageFiles.messageId, messageId));

      expect(seen).toHaveLength(1);
      expect(seen[0]!.parentMessageId).toBe(1);
      expect(seen[0]!.replyToMessageId).toBeNull();
      expect(seen[0]!.fileIds).toEqual(attached.map(({ fileId }) => fileId));
      expect(seen[0]!.fileIds).toHaveLength(1);
    });

    test('should carry the inline reply target', async () => {
      const { caller } = await initTest();
      const { seen, unregister } = listen();

      await caller.messages.send({
        channelId: 1,
        content: 'Inline reply',
        files: [],
        replyToMessageId: 1
      });

      await Bun.sleep(0);
      unregister();

      expect(seen).toHaveLength(1);
      expect(seen[0]!.parentMessageId).toBeNull();
      expect(seen[0]!.replyToMessageId).toBe(1);
      expect(seen[0]!.fileIds).toEqual([]);
    });
  });
});
