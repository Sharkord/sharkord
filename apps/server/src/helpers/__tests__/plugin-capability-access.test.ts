import {
  Permission,
  PluginCapabilityMode,
  PluginCapabilityType,
  type TPluginPermissionDefinition
} from '@sharkord/shared';
import { describe, expect, spyOn, test } from 'bun:test';
import { setCapabilityAccess } from '../../db/queries/plugin-capabilities';
import { pluginManager } from '../../plugins';
import {
  canInvoke,
  canUseCapability,
  getUserIdsWithPluginPermission
} from '../plugin-capability-access';

const PLUGIN_ID = 'permission-test';

const declare = (definition: TPluginPermissionDefinition) => {
  spyOn(pluginManager, 'getPermission').mockImplementation((pluginId, key) =>
    pluginId === PLUGIN_ID && key === definition.key ? definition : undefined
  );
};

const can = (userId: number, key: string) =>
  canUseCapability(userId, PLUGIN_ID, PluginCapabilityType.PERMISSION, key);

describe('plugin capability access', () => {
  test('should grant an owner-only permission to owners alone by default', async () => {
    declare({ key: 'manage', name: 'Manage' });

    expect(await can(1, 'manage')).toBe(true);
    expect(await can(2, 'manage')).toBe(false);
  });

  test('should grant an everyone permission by default', async () => {
    declare({ key: 'play', name: 'Play', defaultAccess: 'everyone' });

    expect(await can(2, 'play')).toBe(true);
  });

  test('should deny an undeclared permission even to owners', async () => {
    declare({ key: 'manage', name: 'Manage' });

    expect(await can(1, 'missing')).toBe(false);
  });

  test('should follow the configured grant over the default', async () => {
    declare({ key: 'manage', name: 'Manage' });

    await setCapabilityAccess(
      PLUGIN_ID,
      PluginCapabilityType.PERMISSION,
      'manage',
      PluginCapabilityMode.PUBLIC,
      []
    );

    expect(await can(2, 'manage')).toBe(true);
  });

  test('should keep owners in a restricted grant without their role', async () => {
    declare({ key: 'play', name: 'Play', defaultAccess: 'everyone' });

    await setCapabilityAccess(
      PLUGIN_ID,
      PluginCapabilityType.PERMISSION,
      'play',
      PluginCapabilityMode.RESTRICTED,
      []
    );

    expect(await can(1, 'play')).toBe(true);
    expect(await can(2, 'play')).toBe(false);
  });

  test('should let owners hide a restricted component from themselves', async () => {
    await setCapabilityAccess(
      PLUGIN_ID,
      PluginCapabilityType.COMPONENT,
      'home_screen',
      PluginCapabilityMode.RESTRICTED,
      []
    );

    expect(
      await canUseCapability(
        1,
        PLUGIN_ID,
        PluginCapabilityType.COMPONENT,
        'home_screen'
      )
    ).toBe(false);
  });

  test('should treat an omitted or null grant as public', async () => {
    expect(await canInvoke(2, PLUGIN_ID, {})).toBe(true);
    expect(await canInvoke(2, PLUGIN_ID, { requiresPermission: null })).toBe(
      true
    );
  });

  test('should require the native permission on top of the grant', async () => {
    declare({ key: 'play', name: 'Play', defaultAccess: 'everyone' });

    expect(
      await canInvoke(2, PLUGIN_ID, {
        requiresPermission: 'play',
        requiresNativePermission: Permission.MANAGE_SETTINGS
      })
    ).toBe(false);
    expect(
      await canInvoke(1, PLUGIN_ID, {
        requiresPermission: 'play',
        requiresNativePermission: Permission.MANAGE_SETTINGS
      })
    ).toBe(true);
  });

  test('should narrow a list of users to the holders of a permission', async () => {
    declare({ key: 'manage', name: 'Manage' });

    expect(
      await getUserIdsWithPluginPermission([1, 2, 5], PLUGIN_ID, 'manage')
    ).toEqual([1]);

    await setCapabilityAccess(
      PLUGIN_ID,
      PluginCapabilityType.PERMISSION,
      'manage',
      PluginCapabilityMode.RESTRICTED,
      [4]
    );

    expect(
      await getUserIdsWithPluginPermission([1, 2, 5], PLUGIN_ID, 'manage')
    ).toEqual([1, 5]);
  });

  test('should refuse to look up holders of an undeclared permission', async () => {
    declare({ key: 'manage', name: 'Manage' });

    await expect(
      getUserIdsWithPluginPermission([1], PLUGIN_ID, 'missing')
    ).rejects.toThrow("Permission 'missing' is not registered.");
  });
});
