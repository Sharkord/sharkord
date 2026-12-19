import type { IRootState } from '@/features/store';
import {
  OWNER_ROLE_ID,
  Permission,
  PluginCapabilityType,
  PluginSlot,
  type TPluginCapabilityAccessRule
} from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import {
  canUsePluginCapabilitySelector,
  hiddenPluginComponentsSelector,
  pluginMenuEntriesSelector
} from '../selectors';

const MEMBER_ROLE = 2;
const MODERATOR_ROLE = 9;

const stateWith = (
  rules: TPluginCapabilityAccessRule[],
  roleIds: number[] = [MEMBER_ROLE]
) =>
  ({
    server: {
      pluginCapabilityAccess: rules,
      ownUserId: 1,
      users: [{ id: 1, roleIds }],
      roles: [
        { id: MEMBER_ROLE, permissions: [] },
        { id: MODERATOR_ROLE, permissions: [Permission.MANAGE_MESSAGES] },
        { id: OWNER_ROLE_ID }
      ]
    }
  }) as unknown as IRootState;

const canUsePlayMusic = (state: IRootState) =>
  canUsePluginCapabilitySelector(
    state,
    'plugin-a',
    PluginCapabilityType.ACTION,
    'playMusic'
  );

const restrictedTo = (roleIds: number[]): TPluginCapabilityAccessRule => ({
  pluginId: 'plugin-a',
  type: PluginCapabilityType.ACTION,
  name: 'playMusic',
  public: false,
  roleIds
});

describe('canUsePluginCapabilitySelector', () => {
  test('unknown permissions and operations are unavailable even to owners', () => {
    const state = stateWith([], [OWNER_ROLE_ID]);

    expect(canUsePlayMusic(state)).toBe(false);
    expect(
      canUsePluginCapabilitySelector(
        state,
        'plugin-a',
        PluginCapabilityType.PERMISSION,
        'skip'
      )
    ).toBe(false);
  });

  test('different roles can grant the plugin and native permissions', () => {
    const rule = {
      ...restrictedTo([MEMBER_ROLE]),
      requiresNativePermission: Permission.MANAGE_MESSAGES
    };

    expect(canUsePlayMusic(stateWith([rule]))).toBe(false);
    expect(canUsePlayMusic(stateWith([rule], [MODERATOR_ROLE]))).toBe(false);
    expect(
      canUsePlayMusic(stateWith([rule], [MEMBER_ROLE, MODERATOR_ROLE]))
    ).toBe(true);
    expect(canUsePlayMusic(stateWith([{ ...rule, public: true }]))).toBe(false);
  });

  test('should allow a role the rule grants', () => {
    expect(canUsePlayMusic(stateWith([restrictedTo([MEMBER_ROLE])]))).toBe(
      true
    );
  });

  test('should refuse a role the rule leaves out', () => {
    expect(canUsePlayMusic(stateWith([restrictedTo([MODERATOR_ROLE])]))).toBe(
      false
    );
  });

  // a restriction granting nobody is how an admin turns a capability off
  test('should refuse a rule that grants no role', () => {
    expect(canUsePlayMusic(stateWith([restrictedTo([])]))).toBe(false);
  });

  test('should hide a disabled channel component even from the owner', () => {
    const rule = {
      pluginId: 'plugin-a',
      type: PluginCapabilityType.COMPONENT,
      name: PluginSlot.CHANNEL_LIST_ITEM,
      public: false,
      roleIds: []
    };
    const state = stateWith([rule], [OWNER_ROLE_ID]);

    expect(hiddenPluginComponentsSelector(state)).toEqual([
      'plugin-a:channel_list_item'
    ]);
    expect(
      canUsePluginCapabilitySelector(state, rule.pluginId, rule.type, rule.name)
    ).toBe(false);
  });

  test('an owner-only component stays hidden from other roles', () => {
    const rule = {
      pluginId: 'plugin-a',
      type: PluginCapabilityType.COMPONENT,
      name: PluginSlot.CHAT_ACTIONS,
      public: false,
      roleIds: [OWNER_ROLE_ID]
    };

    const owner = stateWith([rule], [OWNER_ROLE_ID]);
    const member = stateWith([rule]);

    expect(hiddenPluginComponentsSelector(owner)).toEqual([]);
    expect(hiddenPluginComponentsSelector(member)).toEqual([
      'plugin-a:chat_actions'
    ]);
  });

  test('should allow the owner to use a disabled action', () => {
    expect(
      canUsePlayMusic(stateWith([restrictedTo([])], [OWNER_ROLE_ID]))
    ).toBe(true);
  });

  test('should not answer for the command of the same name', () => {
    const state = stateWith([restrictedTo([MEMBER_ROLE])]);

    expect(
      canUsePluginCapabilitySelector(
        state,
        'plugin-a',
        PluginCapabilityType.COMMAND,
        'playMusic'
      )
    ).toBe(false);
  });

  test('should not answer for another plugin', () => {
    const state = stateWith([restrictedTo([MEMBER_ROLE])]);

    expect(
      canUsePluginCapabilitySelector(
        state,
        'plugin-b',
        PluginCapabilityType.ACTION,
        'playMusic'
      )
    ).toBe(false);
  });
});

test('menu entries are shared across rows and refresh when access changes', () => {
  const state = stateWith([]);
  const slot = PluginSlot.MESSAGE_CONTEXT_MENU;
  const action = { id: 'save', label: 'Save', onSelect: () => undefined };

  state.server.pluginComponents = { 'plugin-a': { [slot]: [action] } };

  const entries = pluginMenuEntriesSelector(state, slot);
  const updated = { ...state, server: { ...state.server } };

  expect(entries).toHaveLength(1);
  expect(
    pluginMenuEntriesSelector(updated, PluginSlot.USER_CONTEXT_MENU)
  ).toEqual([]);
  expect(pluginMenuEntriesSelector(updated, slot)).toBe(entries);

  const restricted = stateWith([
    {
      pluginId: 'plugin-a',
      type: PluginCapabilityType.COMPONENT,
      name: slot,
      public: false,
      roleIds: []
    }
  ]);

  restricted.server.pluginComponents = state.server.pluginComponents;

  expect(pluginMenuEntriesSelector(restricted, slot)).toEqual([]);
});
