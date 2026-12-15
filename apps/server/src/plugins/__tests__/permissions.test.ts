import { PluginCapabilityMode, PluginCapabilityType } from '@sharkord/shared';
import { afterEach, describe, expect, test } from 'bun:test';
import { setCapabilityAccess } from '../../db/queries/plugin-capabilities';
import {
  canInvoke,
  createPluginPermissions,
  pluginPermissions,
  validatePolicy
} from '../permissions';

describe('plugin permissions', () => {
  const id = 'permission-test';

  afterEach(() => {
    pluginPermissions.delete(id);
  });

  test('checks live grants and denies unknown keys even for owners', async () => {
    const permissions = createPluginPermissions(id);

    permissions.register([{ key: 'manage', name: 'Manage queue' }]);

    expect(await permissions.has(1, 'manage')).toBe(true);
    expect(await permissions.has(1, 'missing')).toBe(false);
    expect(await permissions.has(2, 'manage')).toBe(false);
    await expect(permissions.requiresPermission(2, 'manage')).rejects.toThrow(
      'Missing plugin permission'
    );

    await setCapabilityAccess(
      id,
      PluginCapabilityType.PERMISSION,
      'manage',
      PluginCapabilityMode.PUBLIC,
      []
    );

    await permissions.requiresPermission(2, 'manage');
    expect(await permissions.has(2, 'manage')).toBe(true);
  });

  test('rejects duplicate declarations and unknown grants', () => {
    const permissions = createPluginPermissions(id);
    const definition = { key: 'play', name: 'Play' };

    permissions.register([definition]);

    expect(() => permissions.register([definition])).toThrow('Duplicate');
    expect(() => validatePolicy(id, { requiresPermission: 'unknown' })).toThrow(
      'registered plugin permission'
    );
    expect(() =>
      validatePolicy(id, { requiresPermission: null })
    ).not.toThrow();
  });

  test('treats an omitted or null grant as public', async () => {
    expect(() => validatePolicy(id, {})).not.toThrow();
    expect(await canInvoke(2, id, {})).toBe(true);
    expect(await canInvoke(2, id, { requiresPermission: null })).toBe(true);
  });
});
