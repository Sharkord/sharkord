import {
  ChannelPermission,
  type TChannelPermissionsMap
} from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import {
  getChangedChannelPermissions,
  getIdChanges,
  getReactionChanges
} from '../client-event-changes';

const message = { id: 10, channelId: 1 };

const permissions = (canSend: boolean) =>
  ({
    [ChannelPermission.VIEW_CHANNEL]: true,
    [ChannelPermission.SEND_MESSAGES]: canSend
  }) as TChannelPermissionsMap;

describe('getReactionChanges', () => {
  test('reports a reaction that appeared and one that went away', () => {
    const before = [
      { emoji: 'fox', userId: 1, pluginId: null },
      { emoji: 'cat', userId: 2, pluginId: null }
    ];
    const after = [
      { emoji: 'fox', userId: 1, pluginId: null },
      { emoji: 'dog', userId: null, pluginId: 'bot' }
    ];

    expect(getReactionChanges(message, before, after)).toEqual({
      added: [
        {
          messageId: 10,
          channelId: 1,
          emoji: 'dog',
          userId: null,
          pluginId: 'bot'
        }
      ],
      removed: [
        { messageId: 10, channelId: 1, emoji: 'cat', userId: 2, pluginId: null }
      ]
    });
  });

  test('tells apart two users reacting with the same emoji', () => {
    const before = [{ emoji: 'fox', userId: 1, pluginId: null }];
    const after = [
      { emoji: 'fox', userId: 1, pluginId: null },
      { emoji: 'fox', userId: 2, pluginId: null }
    ];

    const { added, removed } = getReactionChanges(message, before, after);

    expect(added.map(({ userId }) => userId)).toEqual([2]);
    expect(removed).toEqual([]);
  });

  test('reports nothing when only something else changed', () => {
    const reactions = [{ emoji: 'fox', userId: 1, pluginId: null }];

    expect(getReactionChanges(message, reactions, [...reactions])).toEqual({
      added: [],
      removed: []
    });
  });
});

describe('getIdChanges', () => {
  test('reports the ids that were added and removed', () => {
    expect(getIdChanges([1, 2, 3], [2, 3, 4, 5])).toEqual({
      added: [4, 5],
      removed: [1]
    });
  });

  test('ignores a different order', () => {
    expect(getIdChanges([1, 2], [2, 1])).toEqual({ added: [], removed: [] });
  });
});

describe('getChangedChannelPermissions', () => {
  test('reports only the channels whose permissions changed', () => {
    const before = {
      1: { channelId: 1, permissions: permissions(true) },
      2: { channelId: 2, permissions: permissions(true) }
    };
    const after = {
      1: { channelId: 1, permissions: permissions(true) },
      2: { channelId: 2, permissions: permissions(false) }
    };

    expect(getChangedChannelPermissions(before, after)).toEqual([
      { channelId: 2, permissions: permissions(false) }
    ]);
  });

  test('reports a channel the user just gained', () => {
    const after = { 3: { channelId: 3, permissions: permissions(true) } };

    expect(getChangedChannelPermissions({}, after)).toEqual([
      { channelId: 3, permissions: permissions(true) }
    ]);
  });
});
