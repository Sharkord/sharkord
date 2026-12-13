import type { IRootState } from '@/features/store';
import { ChannelPermission, OWNER_ROLE_ID, Permission } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { mapStateToPluginState } from '../../selectors';
import { serverSliceActions, serverSliceReducer } from '../../slice';

// the slices keep their identity between dispatches in the real store, so the
// fixture has to as well or the memoization has nothing to hit on
const SLICES = {
  users: [],
  readStatesMap: {},
  channelPermissions: {},
  messagesMap: {},
  typingMap: {},
  voiceMap: {},
  speakingUserIds: [],
  channels: [],
  categories: [],
  roles: [],
  emojis: [],
  pluginsMetadata: [],
  ownUserId: 1,
  selectedChannelId: 1,
  currentVoiceChannelId: undefined,
  ownVoiceState: {
    micMuted: false,
    soundMuted: false,
    webcamEnabled: false,
    serverMuted: false,
    sharingScreen: false
  },
  publicSettings: undefined
};

const APP = {
  hotkeysEnabled: false,
  threadSidebarOpen: false,
  voiceChatSidebarOpen: false,
  pluginUi: {
    language: 'en',
    theme: 'dark',
    isMobile: false,
    leftSidebarOpen: true,
    rightSidebarOpen: true
  }
};

const stateWith = (
  overrides: Record<string, unknown> = {},
  app: Record<string, unknown> = {}
) =>
  ({
    server: { ...SLICES, ...overrides },
    app: { ...APP, ...app }
  }) as unknown as IRootState;

describe('mapStateToPluginState', () => {
  // plugins read state through getState, and the standard react integration
  // re-renders forever unless the snapshot keeps its identity between calls
  test('should return the same snapshot while nothing has changed', () => {
    const state = stateWith();

    expect(mapStateToPluginState(state)).toBe(mapStateToPluginState(state));
  });

  test('should keep its identity when an unrelated part of state changes', () => {
    const before = mapStateToPluginState(stateWith());

    // connected is not part of what a plugin sees
    const after = mapStateToPluginState(stateWith({ connected: true }));

    expect(after).toBe(before);
  });

  test('should return a new snapshot once something it exposes changes', () => {
    const before = mapStateToPluginState(stateWith());
    const after = mapStateToPluginState(stateWith({ selectedChannelId: 42 }));

    expect(after).not.toBe(before);
    expect(after.selectedChannelId).toBe(42);
  });

  // a plugin playing audio for the call has to go quiet when the user deafens
  test('should expose the own voice state as it changes', () => {
    const deafened = { ...SLICES.ownVoiceState, soundMuted: true };
    const after = mapStateToPluginState(stateWith({ ownVoiceState: deafened }));

    expect(after.ownVoiceState.soundMuted).toBe(true);
  });

  test('scopes activity and channel permissions to visible channels', () => {
    const voice = { users: { 2: SLICES.ownVoiceState }, activeSince: null };
    const state = stateWith(
      {
        channels: [{ id: 1 }, { id: 2, private: true }, { id: 3, isDm: true }],
        readStatesMap: { 1: 2, 2: 4, 3: 1 },
        voiceMap: { 1: voice, 2: voice },
        speakingUserIds: [2],
        currentVoiceChannelId: 1,
        users: [
          { id: 1, roleIds: [4], name: 'One' },
          { id: 2, name: 'Two' }
        ],
        roles: [{ id: 4, permissions: [Permission.SEND_MESSAGES] }],
        typingMap: { 'channel:1': [1, 2, 99], 'thread:5': [2] },
        messagesMap: {
          'channel:1': [
            { id: 5, pinned: true },
            { id: 6, pinned: false }
          ]
        }
      },
      { threadSidebarOpen: true, threadChannelId: 1, threadParentMessageId: 5 }
    );

    const snapshot = mapStateToPluginState(state);

    expect(snapshot.permissions).toEqual([Permission.SEND_MESSAGES]);
    expect(snapshot.channelPermissions[1]).toContain(
      ChannelPermission.VIEW_CHANNEL
    );
    expect(snapshot.channelPermissions[2]).toBeUndefined();
    expect(snapshot.voiceMap).toEqual({ 1: voice });
    expect(snapshot.speakingUserIds).toEqual([2]);
    expect(snapshot.unreadCounts).toEqual({ 1: 2, 3: 1 });
    expect(snapshot.totalUnreadCount).toBe(3);
    expect(snapshot.unreadMentionChannelIds).toEqual([3]);
    const pinnedIds = snapshot.loadedPinnedMessages.map(({ id }) => id);

    expect(pinnedIds).toEqual([5]);
    expect(snapshot.typingUserIds).toEqual([2]);
    expect(snapshot.activeThread).toEqual({ channelId: 1, parentMessageId: 5 });
    expect(snapshot.threadTypingUserIds).toEqual([2]);
  });

  test('hides cached data after access is revoked and honors voice move permissions', () => {
    const state = stateWith(
      {
        channels: [
          { id: 1, private: true },
          { id: 2, private: true }
        ],
        channelPermissions: {
          2: {
            permissions: {
              VIEW_CHANNEL: false,
              SPEAK: true,
              SEND_MESSAGES: true
            }
          }
        },
        currentVoiceChannelId: 2,
        messagesMap: { 'channel:1': [{ id: 7, pinned: true }] }
      },
      { threadSidebarOpen: true, threadChannelId: 1, threadParentMessageId: 7 }
    );

    const snapshot = mapStateToPluginState(state);

    expect(snapshot.loadedPinnedMessages).toEqual([]);
    expect(snapshot.activeThread).toBeUndefined();
    expect(snapshot.channelPermissions[2]).toEqual([ChannelPermission.SPEAK]);
  });

  test('tracks main threads, DMs and owner permissions', () => {
    const selectedThread = { channelId: 1, parentMessageId: 5 };
    const server = {
      channels: [
        { id: 1, private: true },
        { id: 3, isDm: true }
      ],
      users: [{ id: 1, roleIds: [OWNER_ROLE_ID] }],
      roles: [{ id: OWNER_ROLE_ID, permissions: [] }]
    };
    const app = { selectedThread, selectedDmChannelId: 3 };

    const thread = mapStateToPluginState(
      stateWith({ ...server, threadsOpen: true }, app)
    );
    const dm = mapStateToPluginState(
      stateWith({ ...server, dmsOpen: true }, app)
    );

    expect(thread.permissions).toEqual(Object.values(Permission));
    expect(thread.channelPermissions[1]).toEqual(
      Object.values(ChannelPermission)
    );
    expect(thread.activeThread).toEqual(selectedThread);
    expect(thread.selectedDmChannelId).toBeUndefined();
    expect(dm.activeThread).toBeUndefined();
    expect(dm.selectedDmChannelId).toBe(3);
  });

  test('keeps the snapshot stable when new messages do not change pins or mentions', () => {
    const channels = [{ id: 1 }];
    const before = mapStateToPluginState(stateWith({ channels }));
    const after = mapStateToPluginState(
      stateWith({
        channels,
        messagesMap: { 'channel:1': [{ id: 3, pinned: false }] }
      })
    );

    expect(after).toBe(before);
  });

  test('only reports current participants until they stop speaking or leave', () => {
    const start = serverSliceActions.setUserSpeaking({
      userId: 2,
      speaking: true
    });
    const stop = serverSliceActions.setUserSpeaking({
      userId: 2,
      speaking: false
    });
    const speaking = serverSliceReducer(undefined, start);
    const repeated = serverSliceReducer(speaking, start);
    const silent = serverSliceReducer(speaking, stop);

    expect(repeated).toBe(speaking);
    expect(silent.speakingUserIds).toEqual([]);

    const left = mapStateToPluginState(
      stateWith({
        channels: [{ id: 1 }],
        currentVoiceChannelId: 1,
        voiceMap: { 1: { users: {}, activeSince: null } },
        speakingUserIds: speaking.speakingUserIds
      })
    );

    expect(left.speakingUserIds).toEqual([]);
  });

  test('should expose exactly the documented keys', () => {
    const snapshot = mapStateToPluginState(stateWith());
    const keys = Object.keys(snapshot);

    expect(keys.sort()).toEqual([
      'activeFullscreenPluginId',
      'activePluginPageId',
      'activeThread',
      'categories',
      'channelPermissions',
      'channels',
      'currentVoiceChannelId',
      'emojis',
      'hotkeysEnabled',
      'isMobile',
      'language',
      'leftSidebarOpen',
      'loadedPinnedMessages',
      'ownUserId',
      'ownVoiceState',
      'permissions',
      'plugins',
      'publicSettings',
      'rightSidebarOpen',
      'roles',
      'selectedChannelId',
      'selectedDmChannelId',
      'speakingUserIds',
      'theme',
      'threadSidebarOpen',
      'threadTypingUserIds',
      'totalUnreadCount',
      'typingUserIds',
      'unreadCounts',
      'unreadMentionChannelIds',
      'users',
      'voiceChatSidebarOpen',
      'voiceMap'
    ]);
  });
});
