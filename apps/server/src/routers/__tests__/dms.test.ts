import {
  DEFAULT_LOCALE,
  ServerEvents,
  type TInvokerContext
} from '@sharkord/shared';
import { beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { desc, eq } from 'drizzle-orm';
import fs from 'fs/promises';
import path from 'path';
import { initTest } from '../../__tests__/helpers';
import { loadMockedPlugins, resetPluginMocks } from '../../__tests__/mocks';
import { tdb } from '../../__tests__/setup';
import { getChannelsReadStatesForUser } from '../../db/queries/channels';
import {
  directMessages,
  files,
  messages,
  settings,
  users
} from '../../db/schema';
import { fileManager } from '../../helpers/file-manager';
import { PUBLIC_PATH, UPLOADS_PATH } from '../../helpers/paths';
import { pluginManager } from '../../plugins';
import { eventBus } from '../../plugins/event-bus';
import { pubsub } from '../../utils/pubsub';

describe('dms router', () => {
  test('should create a direct message channel and allow messaging', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await caller1.messages.send({
      channelId,
      content: 'hello dm',
      files: []
    });

    const page = await caller2.messages.get({
      channelId,
      cursor: null,
      limit: 50
    });

    expect(page.messages.length).toBe(1);
    expect(page.messages[0]!.content).toBe('hello dm');
  });

  test('should reuse existing direct message channel for same pair', async () => {
    const { caller } = await initTest(1);

    const first = await caller.dms.open({ userId: 2 });
    const second = await caller.dms.open({ userId: 2 });

    expect(second.channelId).toBe(first.channelId);
  });

  test('should send direct message conversations on join', async () => {
    const { caller: caller1 } = await initTest(1);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    await caller1.messages.send({
      channelId,
      content: 'list dm',
      files: []
    });

    const { initialData: data1 } = await initTest(1);
    const { initialData: data2 } = await initTest(2);

    expect(data1.directMessages).toContainEqual(
      expect.objectContaining({ channelId, userId: 2 })
    );
    expect(data2.directMessages).toContainEqual(
      expect.objectContaining({ channelId, userId: 1 })
    );
  });

  test('should order conversations by their latest message', async () => {
    const { caller } = await initTest(1);

    const { channelId: firstChannelId } = await caller.dms.open({ userId: 2 });
    const { channelId: secondChannelId } = await caller.dms.open({
      userId: 4
    });

    await Bun.sleep(2);

    await caller.messages.send({
      channelId: firstChannelId,
      content: 'bump',
      files: []
    });

    const { initialData } = await initTest(1);
    const channelIds = initialData.directMessages.map((dm) => dm.channelId);

    expect(channelIds.indexOf(firstChannelId)).toBeLessThan(
      channelIds.indexOf(secondChannelId)
    );
  });

  test('should tell each participant about a new conversation under the other name', async () => {
    const { caller } = await initTest(1);

    const events: { userId: number; payload: unknown }[] = [];

    const subscriptions = [1, 2].map((userId) =>
      pubsub
        .subscribeFor(userId, ServerEvents.DM_CONVERSATION_UPDATE)
        .subscribe({ next: (payload) => events.push({ userId, payload }) })
    );

    const { channelId } = await caller.dms.open({ userId: 2 });

    subscriptions.forEach((subscription) => subscription.unsubscribe());

    expect(events).toEqual([
      {
        userId: 1,
        payload: {
          channelId,
          userId: 2,
          pluginId: null,
          lastMessageAt: expect.any(Number),
          closedAt: null
        }
      },
      {
        userId: 2,
        payload: {
          channelId,
          userId: 1,
          pluginId: null,
          lastMessageAt: expect.any(Number),
          closedAt: expect.any(Number)
        }
      }
    ]);
  });

  test('should reject creating direct message with self', async () => {
    const { caller } = await initTest(1);

    await expect(caller.dms.open({ userId: 1 })).rejects.toThrow(
      'Cannot create a direct message with yourself'
    );
  });

  test('should reject opening a conversation when direct messages are disabled', async () => {
    const { caller } = await initTest(1);

    await tdb
      .update(settings)
      .set({
        directMessagesEnabled: false
      })
      .execute();

    await expect(caller.dms.open({ userId: 2 })).rejects.toThrow(
      'Direct messages are disabled on this server'
    );
  });

  test('should return the same channel when the same pair is opened concurrently', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    // both miss the existence read and both insert. the unique index on the pair makes one
    // of them lose, and the loser must be handed the winner's channel rather than a
    // constraint error
    const [first, second] = await Promise.all([
      caller1.dms.open({ userId: 2 }),
      caller2.dms.open({ userId: 1 })
    ]);

    expect(first.channelId).toBe(second.channelId);

    const rows = await tdb
      .select()
      .from(directMessages)
      .where(eq(directMessages.channelId, first.channelId));

    expect(rows.length).toBe(1);
  });

  // the refusal below covers a non participant marking a dm read. the participant doing it is
  // what the badge depends on, and it is the half that broke in R2
  test('should clear the unread count when a participant reads a dm', async () => {
    const dmChannelId = 3;

    const { caller: sender } = await initTest(3);
    const { caller: reader } = await initTest(4);

    // the seed already leaves user 4 one unread message in this conversation
    const seeded = await getChannelsReadStatesForUser(4, dmChannelId);

    expect(seeded[dmChannelId]).toBe(1);

    await sender.messages.send({
      channelId: dmChannelId,
      content: 'unread on purpose'
    });

    const beforeRead = await getChannelsReadStatesForUser(4, dmChannelId);

    expect(beforeRead[dmChannelId]).toBe(2);

    const readStateUpdates: { channelId: number; count: number }[] = [];

    const subscription = pubsub
      .subscribeFor(4, ServerEvents.CHANNEL_READ_STATES_UPDATE)
      .subscribe({
        next: (update) => {
          readStateUpdates.push(update);
        }
      });

    await reader.channels.markAsRead({ channelId: dmChannelId });

    subscription.unsubscribe();

    const afterRead = await getChannelsReadStatesForUser(4, dmChannelId);

    expect(afterRead[dmChannelId]).toBe(0);

    // the reader's other tabs drop the badge off this event, not off a refetch
    expect(readStateUpdates).toEqual([{ channelId: dmChannelId, count: 0 }]);
  });

  test('should keep a dm read once its newest message has been read', async () => {
    const dmChannelId = 3;

    const { caller: sender } = await initTest(3);
    const { caller: reader } = await initTest(4);

    await sender.messages.send({
      channelId: dmChannelId,
      content: 'first'
    });

    await reader.channels.markAsRead({ channelId: dmChannelId });

    // reopening the same conversation must not resurrect the badge
    await reader.channels.markAsRead({ channelId: dmChannelId });

    const afterSecondRead = await getChannelsReadStatesForUser(4, dmChannelId);

    expect(afterSecondRead[dmChannelId]).toBe(0);

    await sender.messages.send({
      channelId: dmChannelId,
      content: 'second'
    });

    const afterNewMessage = await getChannelsReadStatesForUser(4, dmChannelId);

    expect(afterNewMessage[dmChannelId]).toBe(1);
  });

  test('should refuse a non participant every way into a dm, including the owner', async () => {
    // seeded dm between users 3 and 4
    const dmChannelId = 3;

    const { caller: owner } = await initTest(1);
    const { caller: participant } = await initTest(3);

    await expect(
      owner.messages.get({ channelId: dmChannelId })
    ).rejects.toThrow('You are not a participant in this DM channel');

    // send refuses earlier, on the channel permission, so it never reaches the membership
    // check. still a refusal, and the vaguer message leaks less about who is in the dm
    await expect(
      owner.messages.send({ channelId: dmChannelId, content: 'let me in' })
    ).rejects.toThrow('Insufficient channel permissions');

    await expect(
      owner.channels.markAsRead({ channelId: dmChannelId })
    ).rejects.toThrow('You are not a participant in this DM channel');

    // the same reads work for someone who is actually in it, so the refusals above are the
    // membership check and not the routes being broken
    await expect(
      participant.messages.get({ channelId: dmChannelId })
    ).resolves.toBeDefined();
  });

  describe('closing a conversation', () => {
    const getConversation = async (userId: number, channelId: number) => {
      const { initialData } = await initTest(userId);

      return initialData.directMessages.find(
        (dm) => dm.channelId === channelId
      );
    };

    const isVisible = (dm: {
      closedAt: number | null;
      lastMessageAt: number;
    }) => dm.closedAt === null || dm.lastMessageAt > dm.closedAt;

    test('should keep a new conversation hidden for the other user until a message arrives', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await caller.dms.open({ userId: 2 });

      expect(isVisible((await getConversation(1, channelId))!)).toBe(true);
      expect(isVisible((await getConversation(2, channelId))!)).toBe(false);

      await Bun.sleep(2);

      await caller.messages.send({ channelId, content: 'hi', files: [] });

      expect(isVisible((await getConversation(2, channelId))!)).toBe(true);
    });

    test('should hide a conversation for the caller only', async () => {
      const { caller: caller1 } = await initTest(1);
      const { caller: caller2 } = await initTest(2);

      const { channelId } = await caller1.dms.open({ userId: 2 });

      await caller1.messages.send({ channelId, content: 'hi', files: [] });
      await caller2.dms.close({ channelId });

      expect(isVisible((await getConversation(2, channelId))!)).toBe(false);
      expect(isVisible((await getConversation(1, channelId))!)).toBe(true);
    });

    test('should bring a closed conversation back on a new message, history intact', async () => {
      const { caller: caller1 } = await initTest(1);
      const { caller: caller2 } = await initTest(2);

      const { channelId } = await caller1.dms.open({ userId: 2 });

      await caller1.messages.send({ channelId, content: 'first', files: [] });
      await caller2.dms.close({ channelId });

      await Bun.sleep(2);

      await caller1.messages.send({ channelId, content: 'second', files: [] });

      expect(isVisible((await getConversation(2, channelId))!)).toBe(true);

      const { messages } = await caller2.messages.get({ channelId });

      expect(messages.map((message) => message.content)).toEqual([
        'second',
        'first'
      ]);
    });

    test('should bring a closed conversation back when the caller opens it again', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await caller.dms.open({ userId: 2 });

      await caller.dms.close({ channelId });

      expect((await getConversation(1, channelId))!.closedAt).not.toBeNull();

      const reopened = await caller.dms.open({ userId: 2 });

      expect(reopened.channelId).toBe(channelId);
      expect((await getConversation(1, channelId))!.closedAt).toBeNull();
    });

    test('should mark a closed conversation as read', async () => {
      const { caller: caller1 } = await initTest(1);
      const { caller: caller2 } = await initTest(2);

      const { channelId } = await caller1.dms.open({ userId: 2 });

      await caller1.messages.send({ channelId, content: 'unread', files: [] });

      expect(
        (await getChannelsReadStatesForUser(2, channelId))[channelId]
      ).toBe(1);

      await caller2.dms.close({ channelId });

      expect(
        (await getChannelsReadStatesForUser(2, channelId))[channelId]
      ).toBe(0);
    });

    test('should publish the closed conversation to the caller', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await caller.dms.open({ userId: 2 });

      const events: unknown[] = [];

      const subscription = pubsub
        .subscribeFor(1, ServerEvents.DM_CONVERSATION_UPDATE)
        .subscribe({ next: (payload) => events.push(payload) });

      await caller.dms.close({ channelId });

      subscription.unsubscribe();

      expect(events).toEqual([
        {
          channelId,
          userId: 2,
          pluginId: null,
          lastMessageAt: expect.any(Number),
          closedAt: expect.any(Number)
        }
      ]);
    });

    test('should throw when the conversation does not exist', async () => {
      const { caller } = await initTest(1);

      await expect(caller.dms.close({ channelId: 999999 })).rejects.toThrow(
        'Conversation not found'
      );
    });

    test('should throw when the caller is not part of the conversation', async () => {
      const { caller } = await initTest(1);

      // channel 3 is the dm between users 3 and 4
      await expect(caller.dms.close({ channelId: 3 })).rejects.toThrow(
        'Conversation not found'
      );
    });

    test('should throw when direct messages are disabled', async () => {
      const { caller } = await initTest(3);

      await tdb
        .update(settings)
        .set({ directMessagesEnabled: false })
        .execute();

      await expect(caller.dms.close({ channelId: 3 })).rejects.toThrow(
        'Direct messages are disabled on this server'
      );
    });

    test('should reject an input without a channel', async () => {
      const { caller } = await initTest(1);

      // @ts-expect-error testing invalid input
      await expect(caller.dms.close({})).rejects.toThrow();
    });
  });
});

describe('direct message visibility', () => {
  const getConversation = async (userId: number, channelId: number) => {
    const { initialData } = await initTest(userId);

    return initialData.directMessages.find((dm) => dm.channelId === channelId);
  };

  const isVisible = (dm: { closedAt: number | null; lastMessageAt: number }) =>
    dm.closedAt === null || dm.lastMessageAt > dm.closedAt;

  test('the other user opening an empty conversation through + shows it for them', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    expect(isVisible((await getConversation(2, channelId))!)).toBe(false);

    const reopened = await caller2.dms.open({ userId: 1 });

    expect(reopened.channelId).toBe(channelId);
    expect(isVisible((await getConversation(2, channelId))!)).toBe(true);
  });

  test('reopening a closed conversation keeps every earlier message', async () => {
    const { caller } = await initTest(1);

    const { channelId } = await caller.dms.open({ userId: 2 });

    await caller.messages.send({ channelId, content: 'before', files: [] });
    await caller.dms.close({ channelId });
    await caller.dms.open({ userId: 2 });

    const { messages } = await caller.messages.get({ channelId });

    expect(messages.map((message) => message.content)).toEqual(['before']);
  });

  test('a thread reply in a closed conversation brings it back', async () => {
    const { caller: caller1 } = await initTest(1);
    const { caller: caller2 } = await initTest(2);

    const { channelId } = await caller1.dms.open({ userId: 2 });

    const parentId = await caller1.messages.send({
      channelId,
      content: 'parent',
      files: []
    });

    await caller2.dms.close({ channelId });
    await Bun.sleep(2);

    await caller1.messages.send({
      channelId,
      content: 'reply',
      files: [],
      parentMessageId: parentId!
    });

    expect(isVisible((await getConversation(2, channelId))!)).toBe(true);
  });

  test('closing one conversation leaves the caller other conversations alone', async () => {
    const { caller } = await initTest(1);

    const { channelId: firstChannelId } = await caller.dms.open({ userId: 2 });
    const { channelId: secondChannelId } = await caller.dms.open({ userId: 4 });

    await caller.dms.close({ channelId: firstChannelId });

    expect(isVisible((await getConversation(1, secondChannelId))!)).toBe(true);
  });

  test('closing a conversation twice keeps it closed', async () => {
    const { caller } = await initTest(1);

    const { channelId } = await caller.dms.open({ userId: 2 });

    await caller.dms.close({ channelId });
    await caller.dms.close({ channelId });

    expect(isVisible((await getConversation(1, channelId))!)).toBe(false);
  });

  test('closing a regular channel id is refused', async () => {
    const { caller } = await initTest(1);

    await expect(caller.dms.close({ channelId: 1 })).rejects.toThrow(
      'Conversation not found'
    );
  });
});

describe('plugin conversations', () => {
  // plugin-message-actions takes direct messages and echoes every one back
  const PLUGIN_ID = 'plugin-message-actions';

  const invokerCtx: TInvokerContext = {
    userId: 1,
    source: 'api',
    currentVoiceChannelId: undefined,
    locale: DEFAULT_LOCALE
  };

  const runCommand = (name: string, args: Record<string, unknown> = {}) =>
    pluginManager.executeCommand(PLUGIN_ID, name, invokerCtx, args);

  const sendDm = async (userId: number, content: string) =>
    (await runCommand('send-dm', { userId, content })) as {
      channelId: number;
      messageId: number;
    };

  const getConversation = async (userId: number, channelId: number) => {
    const { initialData } = await initTest(userId);

    return initialData.directMessages.find((dm) => dm.channelId === channelId);
  };

  const isVisible = (dm: { closedAt: number | null; lastMessageAt: number }) =>
    dm.closedAt === null || dm.lastMessageAt > dm.closedAt;

  const getRow = (channelId: number) =>
    tdb
      .select()
      .from(directMessages)
      .where(eq(directMessages.channelId, channelId))
      .get();

  beforeEach(async () => {
    await loadMockedPlugins();
    await resetPluginMocks();
    await pluginManager.load(PLUGIN_ID);
  });

  describe('opening', () => {
    test('should open a conversation with the plugin, shown to the user right away', async () => {
      const { caller } = await initTest(1);

      const published: unknown[] = [];

      const subscription = pubsub
        .subscribeFor(1, ServerEvents.CHANNEL_CREATE)
        .subscribe({ next: (payload) => published.push(payload) });

      const { channelId } = await caller.dms.openPlugin({
        pluginId: PLUGIN_ID
      });

      subscription.unsubscribe();

      expect(await getRow(channelId)).toEqual(
        expect.objectContaining({
          userOneId: 1,
          userTwoId: null,
          pluginId: PLUGIN_ID,
          userOneClosedAt: null
        })
      );
      expect(published).toEqual([expect.objectContaining({ id: channelId })]);
      expect(await getConversation(1, channelId)).toEqual({
        channelId,
        userId: null,
        pluginId: PLUGIN_ID,
        lastMessageAt: expect.any(Number),
        closedAt: null
      });
    });

    test('should reuse the conversation and bring it back once closed', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await caller.dms.openPlugin({
        pluginId: PLUGIN_ID
      });

      await caller.dms.close({ channelId });

      const reopened = await caller.dms.openPlugin({ pluginId: PLUGIN_ID });

      expect(reopened.channelId).toBe(channelId);
      expect((await getRow(channelId))!.userOneClosedAt).toBeNull();
    });

    test('should reject a user without the use plugins permission', async () => {
      const { caller } = await initTest(2);

      await expect(
        caller.dms.openPlugin({ pluginId: PLUGIN_ID })
      ).rejects.toThrow('Insufficient permissions');
    });

    test('should answer the same for a missing plugin and one that takes no messages', async () => {
      const { caller } = await initTest(1);

      await pluginManager.load('plugin-a');

      await expect(
        caller.dms.openPlugin({ pluginId: 'plugin-a' })
      ).rejects.toThrow('Plugin not found');
      await expect(
        caller.dms.openPlugin({ pluginId: 'plugin-missing' })
      ).rejects.toThrow('Plugin not found');
    });

    test('should reject a plugin that stopped taking messages', async () => {
      const { caller } = await initTest(1);

      await runCommand('stop-dms');

      await expect(
        caller.dms.openPlugin({ pluginId: PLUGIN_ID })
      ).rejects.toThrow('Plugin not found');
    });

    test('should reject when direct messages are disabled', async () => {
      const { caller } = await initTest(1);

      await tdb.update(settings).set({ directMessagesEnabled: false });

      await expect(
        caller.dms.openPlugin({ pluginId: PLUGIN_ID })
      ).rejects.toThrow('Direct messages are disabled on this server');
    });

    test('should reject an invalid plugin id', async () => {
      const { caller } = await initTest(1);

      await expect(caller.dms.openPlugin({ pluginId: '' })).rejects.toThrow();
    });
  });

  describe('messaging the plugin', () => {
    test('should deliver a user message to the plugin, which answers in the conversation', async () => {
      const { caller } = await initTest(1);
      const deliver = spyOn(pluginManager, 'deliverDirectMessage');

      const { channelId } = await caller.dms.openPlugin({
        pluginId: PLUGIN_ID
      });

      const messageId = await caller.messages.send({
        channelId,
        content: 'hello plugin',
        files: []
      });

      expect(deliver).toHaveBeenCalledTimes(1);
      expect(deliver).toHaveBeenCalledWith(PLUGIN_ID, {
        messageId: messageId!,
        channelId,
        userId: 1,
        content: 'hello plugin',
        textContent: 'hello plugin',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      // the route does not wait for the plugin, the test does
      await deliver.mock.results[0]!.value;

      const reply = await tdb
        .select()
        .from(messages)
        .where(eq(messages.channelId, channelId))
        .all();

      expect(reply).toEqual([
        expect.objectContaining({ userId: 1, pluginId: null }),
        expect.objectContaining({
          userId: null,
          pluginId: PLUGIN_ID,
          content: '<p>echo: hello plugin</p>'
        })
      ]);

      // the plugin's own answer is never handed back to it
      expect(deliver).toHaveBeenCalledTimes(1);
    });

    test('should not deliver messages from conversations between users', async () => {
      const { caller } = await initTest(1);
      const deliver = spyOn(pluginManager, 'deliverDirectMessage');

      const { channelId } = await caller.dms.open({ userId: 2 });

      await caller.messages.send({ channelId, content: 'hi', files: [] });

      expect(deliver).not.toHaveBeenCalled();
    });

    test('should reject a message once the plugin stopped taking them', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await caller.dms.openPlugin({
        pluginId: PLUGIN_ID
      });

      await runCommand('stop-dms');

      await expect(
        caller.messages.send({ channelId, content: 'anyone?', files: [] })
      ).rejects.toThrow('This plugin is not available.');
    });

    test('should reject a message once the plugin is disabled, keeping the history readable', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await caller.dms.openPlugin({
        pluginId: PLUGIN_ID
      });

      await pluginManager.togglePlugin(PLUGIN_ID, false);

      await expect(
        caller.messages.send({ channelId, content: 'anyone?', files: [] })
      ).rejects.toThrow('This plugin is not available.');
      await expect(
        caller.messages.get({ channelId, cursor: null, limit: 50 })
      ).resolves.toBeDefined();
    });

    test('should reject a reply from a user without the use plugins permission', async () => {
      const { caller } = await initTest(2);

      const { channelId } = await sendDm(2, 'hello');

      await expect(
        caller.messages.send({ channelId, content: 'hi', files: [] })
      ).rejects.toThrow('Insufficient permissions');
    });

    test('should keep everyone else out of the conversation, the owner included', async () => {
      const { channelId } = await sendDm(2, 'only for user 2');
      const { caller } = await initTest(1);

      await expect(
        caller.messages.get({ channelId, cursor: null, limit: 50 })
      ).rejects.toThrow('You are not a participant in this DM channel');
      await expect(
        caller.messages.send({ channelId, content: 'hi', files: [] })
      ).rejects.toThrow('Insufficient channel permissions');
    });
  });

  describe('the plugin sending', () => {
    test('should create the conversation with the message, hidden until it arrives', async () => {
      const { channelId, messageId } = await sendDm(2, '<p>welcome</p>');

      const message = await tdb
        .select()
        .from(messages)
        .where(eq(messages.id, messageId))
        .get();

      expect(message).toEqual(
        expect.objectContaining({
          channelId,
          userId: null,
          pluginId: PLUGIN_ID,
          content: '<p>welcome</p>'
        })
      );
      expect(isVisible((await getConversation(2, channelId))!)).toBe(true);
    });

    test('should leave no visible conversation when the message is rejected', async () => {
      await expect(sendDm(2, '   ')).rejects.toThrow(
        'Plugin message content cannot be empty.'
      );

      const row = await tdb
        .select()
        .from(directMessages)
        .where(eq(directMessages.pluginId, PLUGIN_ID))
        .get();

      expect(isVisible((await getConversation(2, row!.channelId))!)).toBe(
        false
      );
    });

    test('should reuse the conversation and bring it back after the user closed it', async () => {
      const { caller } = await initTest(1);

      const { channelId } = await sendDm(1, 'first');

      await caller.dms.close({ channelId });

      expect(isVisible((await getConversation(1, channelId))!)).toBe(false);

      await Bun.sleep(2);

      const second = await sendDm(1, 'second');

      expect(second.channelId).toBe(channelId);
      expect(isVisible((await getConversation(1, channelId))!)).toBe(true);
    });

    test('should reject a missing or banned user', async () => {
      await tdb.update(users).set({ banned: true }).where(eq(users.id, 2));

      await expect(sendDm(999, 'hi')).rejects.toThrow('User not found');
      await expect(sendDm(2, 'hi')).rejects.toThrow('User not found');
    });

    test('should reject when direct messages are disabled', async () => {
      await tdb.update(settings).set({ directMessagesEnabled: false });

      await expect(sendDm(1, 'hi')).rejects.toThrow(
        'Direct messages are disabled on this server'
      );
    });

    test('should refuse to send before the plugin takes messages, creating nothing', async () => {
      await runCommand('stop-dms');

      await expect(sendDm(1, 'hi')).rejects.toThrow(
        'Register ctx.dms.onMessage before sending direct messages.'
      );

      const rows = await tdb
        .select()
        .from(directMessages)
        .where(eq(directMessages.pluginId, PLUGIN_ID))
        .all();

      expect(rows).toEqual([]);
    });

    test('should refuse to post into a conversation between users', async () => {
      // seeded channel 3 is the DM between users 3 and 4
      await expect(
        runCommand('send-message', { channelId: 3, content: 'hijack' })
      ).rejects.toThrow('Plugins can only send to their own direct messages.');
    });
  });

  describe('reading its conversations', () => {
    type TConversation = {
      userId: number;
      channelId: number;
      createdAt: number;
      lastMessageAt: number | null;
    };

    const list = async (options?: Record<string, unknown>) =>
      (
        (await runCommand(
          'list-dms',
          options ? { options: JSON.stringify(options) } : {}
        )) as { conversations: TConversation[] }
      ).conversations;

    const get = async (userId: number) =>
      (
        (await runCommand('get-dm', { userId })) as {
          conversation: TConversation | null;
        }
      ).conversation;

    const newestMessageAt = async (channelId: number) => {
      const [newest] = await tdb
        .select({ createdAt: messages.createdAt })
        .from(messages)
        .where(eq(messages.channelId, channelId))
        .orderBy(desc(messages.createdAt))
        .limit(1);

      return newest!.createdAt;
    };

    test('should list only its own conversations, with their latest message', async () => {
      const { caller } = await initTest(1);
      const { channelId: opened } = await caller.dms.openPlugin({
        pluginId: PLUGIN_ID
      });
      const { channelId: messaged } = await sendDm(2, '<p>hi</p>');
      const { channelId: someoneElses } = await sendDm(5, '<p>hi</p>');

      await tdb
        .update(directMessages)
        .set({ pluginId: 'plugin-b' })
        .where(eq(directMessages.channelId, someoneElses));

      expect(await list()).toEqual([
        {
          userId: 1,
          channelId: opened,
          createdAt: expect.any(Number),
          lastMessageAt: null
        },
        {
          userId: 2,
          channelId: messaged,
          createdAt: expect.any(Number),
          lastMessageAt: await newestMessageAt(messaged)
        }
      ]);
    });

    test('should count a message from the user as the latest', async () => {
      const { channelId } = await sendDm(1, '<p>hi</p>');
      const { caller } = await initTest(1);

      await caller.messages.send({
        channelId,
        content: '<p>answer</p>',
        files: []
      });

      const [conversation] = await list();

      expect(conversation!.lastMessageAt).toBe(
        await newestMessageAt(channelId)
      );
    });

    test('should page with limit and after', async () => {
      const first = await sendDm(1, '<p>a</p>');
      const second = await sendDm(2, '<p>b</p>');

      const firstPage = await list({ limit: 1 });
      const secondPage = await list({ limit: 1, after: first.channelId });

      expect(firstPage.map(({ channelId }) => channelId)).toEqual([
        first.channelId
      ]);
      expect(secondPage.map(({ channelId }) => channelId)).toEqual([
        second.channelId
      ]);
    });

    test('should refuse a limit out of range', async () => {
      await expect(list({ limit: 0 })).rejects.toThrow(
        'You can only request up to 100 conversations at a time.'
      );
      await expect(list({ limit: 101 })).rejects.toThrow(
        'You can only request up to 100 conversations at a time.'
      );
    });

    test('should find the conversation with a user without creating one', async () => {
      const { channelId } = await sendDm(2, '<p>hi</p>');

      expect(await get(2)).toEqual({
        userId: 2,
        channelId,
        createdAt: expect.any(Number),
        lastMessageAt: await newestMessageAt(channelId)
      });
      expect(await get(5)).toBeNull();
      expect(
        await tdb
          .select()
          .from(directMessages)
          .where(eq(directMessages.userOneId, 5))
      ).toHaveLength(0);
    });
  });

  describe('metadata', () => {
    const getMetadata = () =>
      pluginManager
        .getActivePluginMetadata()
        .find((entry) => entry.pluginId === PLUGIN_ID);

    test('should tell clients the plugin takes messages until it stops', async () => {
      expect(getMetadata()!.directMessages).toBe(true);

      const published: unknown[] = [];

      const subscription = pubsub
        .subscribe(ServerEvents.PLUGIN_METADATA_CHANGE)
        .subscribe({ next: (payload) => published.push(payload) });

      await runCommand('stop-dms');

      subscription.unsubscribe();

      expect(getMetadata()!.directMessages).toBe(false);
      expect(published).toEqual([
        expect.arrayContaining([
          expect.objectContaining({
            pluginId: PLUGIN_ID,
            directMessages: false
          })
        ])
      ]);
    });
  });
});

// seed: channel 3 is the direct message between user 3 and user 4, and
// message 2 and the file dm.txt are in it
describe('privacy of direct messages from plugins', () => {
  const DM_CHANNEL_ID = 3;
  const DM_MESSAGE_ID = 2;

  const invokerCtx: TInvokerContext = {
    userId: 1,
    source: 'api',
    currentVoiceChannelId: undefined,
    locale: DEFAULT_LOCALE
  };

  const run = (
    pluginId: string,
    name: string,
    args: Record<string, unknown> = {}
  ) => pluginManager.executeCommand(pluginId, name, invokerCtx, args);

  beforeEach(async () => {
    await loadMockedPlugins();
    await resetPluginMocks();
  });

  test('should not tell any plugin about activity in a direct message', async () => {
    const received: { channelId?: number }[] = [];
    const events = [
      'message:created',
      'message:updated',
      'message:deleted',
      'message:pinned',
      'reaction:added'
    ] as const;

    for (const event of events) {
      eventBus.register('privacy-listener', event, (payload) => {
        received.push(payload);
      });
    }

    // routes do not await the emit, so the spy is what lets the test wait for
    // every handler to have run
    const emit = spyOn(eventBus, 'emit');
    const settle = () =>
      Promise.all(emit.mock.results.map(({ value }) => value));

    const { caller } = await initTest(1);
    const { channelId } = await caller.dms.open({ userId: 2 });

    await caller.messages.send({
      channelId,
      content: '<p>secret</p>',
      files: []
    });

    const sent = await caller.messages.get({
      channelId,
      cursor: null,
      limit: 1
    });
    const messageId = sent.messages[0]!.id;

    await caller.messages.edit({ messageId, content: '<p>edited</p>' });
    await caller.messages.toggleReaction({ messageId, emoji: 'wave' });
    await caller.messages.setPinned({ messageId, pinned: true });
    await caller.messages.delete({ messageId });
    await settle();

    expect(received).toEqual([]);

    await caller.messages.send({
      channelId: 1,
      content: '<p>public</p>',
      files: []
    });
    await settle();

    expect(received).toEqual([expect.objectContaining({ channelId: 1 })]);

    eventBus.unload('privacy-listener');
  });

  test('should not run message hooks on a direct message', async () => {
    await pluginManager.load('plugin-before-message-save');

    const { caller } = await initTest(3);

    await caller.messages.send({
      channelId: DM_CHANNEL_ID,
      content: '<p>rejectme rewriteme</p>',
      files: []
    });

    const page = await caller.messages.get({
      channelId: DM_CHANNEL_ID,
      cursor: null,
      limit: 1
    });

    expect(page.messages[0]!.content).toBe('<p>rejectme rewriteme</p>');
  });

  test('should not run delete hooks on a direct message', async () => {
    await pluginManager.load('plugin-before-message-save');

    const { caller } = await initTest(3);

    const messageId = (await caller.messages.send({
      channelId: DM_CHANNEL_ID,
      content: '<p>keepme</p>',
      files: []
    }))!;

    await caller.messages.delete({ messageId });

    const page = await caller.messages.get({
      channelId: DM_CHANNEL_ID,
      cursor: null,
      limit: 1
    });

    expect(page.messages.map(({ id }) => id)).not.toContain(messageId);
  });

  test('should not run reaction hooks on a direct message', async () => {
    await pluginManager.load('plugin-before-message-save');

    // seeded members may not react, so the owner opens a conversation of its own
    const { caller } = await initTest(1);
    const { channelId } = await caller.dms.open({ userId: 2 });

    await caller.messages.send({ channelId, content: '<p>hi</p>', files: [] });

    const sent = await caller.messages.get({
      channelId,
      cursor: null,
      limit: 1
    });

    await caller.messages.toggleReaction({
      messageId: sent.messages[0]!.id,
      emoji: 'no_entry'
    });

    const page = await caller.messages.get({
      channelId,
      cursor: null,
      limit: 1
    });

    expect(page.messages[0]!.reactions.map(({ emoji }) => emoji)).toEqual([
      'no_entry'
    ]);
  });

  test('should not run file hooks on an attachment of a direct message', async () => {
    await pluginManager.load('plugin-before-file-save');

    const fileName = `dm-attachment-${Date.now()}.txt`;
    const sourcePath = path.join(UPLOADS_PATH, fileName);

    await fs.writeFile(sourcePath, 'private content');

    const { size } = await fs.stat(sourcePath);
    const tempFile = await fileManager.addTemporaryFile({
      filePath: sourcePath,
      size,
      originalName: fileName,
      userId: 3
    });

    const { caller } = await initTest(3);

    await caller.messages.send({
      channelId: DM_CHANNEL_ID,
      content: '<p>attached</p>',
      files: [tempFile.id]
    });

    const saved = await tdb
      .select({ name: files.name })
      .from(files)
      .where(eq(files.originalName, fileName))
      .get();
    const savedPath = path.join(PUBLIC_PATH, saved!.name);

    expect(await fs.readFile(savedPath, 'utf-8')).toBe('private content');

    await fs.unlink(savedPath);
  });

  test('should answer reads of a direct message as if it did not exist', async () => {
    await pluginManager.load('plugin-message-actions');

    expect(
      await run('plugin-message-actions', 'list-messages', {
        channelId: DM_CHANNEL_ID
      })
    ).toMatchObject({ count: 0 });

    expect(
      await run('plugin-message-actions', 'get-message', {
        messageId: DM_MESSAGE_ID
      })
    ).toEqual({ found: false, content: null });
  });

  test('should never find a direct message in a search', async () => {
    await pluginManager.load('plugin-message-actions');

    const { caller } = await initTest(3);

    await caller.messages.send({
      channelId: DM_CHANNEL_ID,
      content: '<p>private needle</p>',
      files: []
    });

    expect(
      await run('plugin-message-actions', 'search-messages', {
        query: 'private needle'
      })
    ).toEqual({ ids: [], createdAt: [] });

    expect(
      await run('plugin-message-actions', 'search-messages', {
        query: 'private needle',
        channelId: DM_CHANNEL_ID
      })
    ).toEqual({ ids: [], createdAt: [] });
  });

  test('should not hand out the attachments of a direct message', async () => {
    await pluginManager.load('plugin-b');

    const file = await tdb
      .select({ id: files.id })
      .from(files)
      .where(eq(files.originalName, 'dm.txt'))
      .get();

    expect(await run('plugin-b', 'read-file', { fileId: file!.id })).toEqual({
      found: false
    });
  });

  test('should not hand out a direct message channel', async () => {
    await pluginManager.load('plugin-b');

    const result = (await run('plugin-b', 'lookup', {
      userId: 1,
      channelId: DM_CHANNEL_ID,
      categoryId: 1,
      roleId: 1
    })) as { channel?: string };

    expect(result.channel).toBeUndefined();
  });

  test('should refuse pinning or reacting to a direct message', async () => {
    await pluginManager.load('plugin-b');

    await expect(
      run('plugin-b', 'pin', { messageId: DM_MESSAGE_ID, pinned: true })
    ).rejects.toThrow('Message not found');

    await expect(
      run('plugin-b', 'react', { messageId: DM_MESSAGE_ID, emoji: 'wave' })
    ).rejects.toThrow('Message not found');
  });

  test('should not let a plugin delete a direct message between users', async () => {
    await pluginManager.load('plugin-message-actions');

    await expect(
      run('plugin-message-actions', 'delete-message', {
        messageId: DM_MESSAGE_ID
      })
    ).rejects.toThrow('Message not found');

    const message = await tdb
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.id, DM_MESSAGE_ID))
      .get();

    expect(message).toBeDefined();
  });

  test('should let a plugin delete in its own conversation', async () => {
    await pluginManager.load('plugin-message-actions');

    const { messageId } = (await run('plugin-message-actions', 'send-dm', {
      userId: 1,
      content: '<p>hello</p>'
    })) as { messageId: number };

    await run('plugin-message-actions', 'delete-message', { messageId });

    const message = await tdb
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.id, messageId))
      .get();

    expect(message).toBeUndefined();
  });

  // messages.send with the id of an existing conversation must not get around
  // what dms.send checks before it starts one
  test('should not post into its conversation with a banned user', async () => {
    await pluginManager.load('plugin-message-actions');

    const { channelId } = (await run('plugin-message-actions', 'send-dm', {
      userId: 2,
      content: '<p>hello</p>'
    })) as { channelId: number };

    await tdb.update(users).set({ banned: true }).where(eq(users.id, 2));

    await expect(
      run('plugin-message-actions', 'send-message', {
        channelId,
        content: '<p>still there?</p>'
      })
    ).rejects.toThrow('User not found');
  });

  test('should not post into its conversation once direct messages are off', async () => {
    await pluginManager.load('plugin-message-actions');

    const { channelId } = (await run('plugin-message-actions', 'send-dm', {
      userId: 1,
      content: '<p>hello</p>'
    })) as { channelId: number };

    await tdb.update(settings).set({ directMessagesEnabled: false });

    await expect(
      run('plugin-message-actions', 'send-message', {
        channelId,
        content: '<p>still there?</p>'
      })
    ).rejects.toThrow('Direct messages are disabled on this server');
  });

  test('should still let a plugin read its own conversations', async () => {
    await pluginManager.load('plugin-message-actions');

    const { channelId } = (await run('plugin-message-actions', 'send-dm', {
      userId: 1,
      content: '<p>hello</p>'
    })) as { channelId: number };

    const list = (await run('plugin-message-actions', 'list-messages', {
      channelId
    })) as { contents: string[] };

    expect(list.contents).toEqual(['<p>hello</p>']);
  });

  test('should keep a conversation with one plugin from the others', async () => {
    await pluginManager.load('plugin-message-actions');
    await pluginManager.load('plugin-b');

    const { messageId } = (await run('plugin-message-actions', 'send-dm', {
      userId: 1,
      content: '<p>hello</p>'
    })) as { messageId: number };

    await expect(
      run('plugin-b', 'react', { messageId, emoji: 'wave' })
    ).rejects.toThrow('Message not found');
  });
});
