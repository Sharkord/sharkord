import { Permission } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { PluginPermissionRegistry } from '../permission-registry';

describe('PluginPermissionRegistry', () => {
  const id = 'permission-test';

  test('should store declared permissions per plugin', () => {
    const registry = new PluginPermissionRegistry();

    registry.register(id, [{ key: 'manage', name: 'Manage queue' }]);

    expect(registry.get(id, 'manage')).toEqual({
      key: 'manage',
      name: 'Manage queue'
    });
    expect(registry.get('other-plugin', 'manage')).toBeUndefined();
    expect(registry.list(id)).toHaveLength(1);
  });

  test('should reject a duplicate key without storing the rest of the batch', () => {
    const registry = new PluginPermissionRegistry();

    registry.register(id, [{ key: 'play', name: 'Play' }]);

    expect(() =>
      registry.register(id, [
        { key: 'skip', name: 'Skip' },
        { key: 'play', name: 'Play' }
      ])
    ).toThrow("Duplicate plugin permission 'play'.");
    expect(registry.get(id, 'skip')).toBeUndefined();
  });

  test('should reject invalid keys', () => {
    const registry = new PluginPermissionRegistry();

    expect(() =>
      registry.register(id, [{ key: 'has spaces', name: 'Bad' }])
    ).toThrow();
  });

  test('should only accept policies naming a registered permission', () => {
    const registry = new PluginPermissionRegistry();

    registry.register(id, [{ key: 'play', name: 'Play' }]);

    expect(() =>
      registry.validatePolicy(id, { requiresPermission: 'unknown' })
    ).toThrow(
      "requiresPermission 'unknown' is not a registered plugin permission."
    );
    expect(() =>
      registry.validatePolicy(id, { requiresPermission: 'play' })
    ).not.toThrow();
    expect(() =>
      registry.validatePolicy(id, { requiresPermission: null })
    ).not.toThrow();
    expect(() => registry.validatePolicy(id, {})).not.toThrow();
  });

  test.each([[false], [0], [{}], [[]]])(
    'rejects malformed plugin permissions (%j)',
    (value) => {
      const registry = new PluginPermissionRegistry();

      expect(() =>
        registry.validatePolicy(id, {
          requiresPermission: value as unknown as string
        })
      ).toThrow('not a registered plugin permission');
    }
  );

  test('should reject an unknown native permission', () => {
    const registry = new PluginPermissionRegistry();

    expect(() =>
      registry.validatePolicy(id, {
        requiresNativePermission: 'NOT_A_PERMISSION' as Permission
      })
    ).toThrow('Invalid Sharkord permission.');
  });

  test('should forget a plugin on unload', () => {
    const registry = new PluginPermissionRegistry();

    registry.register(id, [{ key: 'play', name: 'Play' }]);
    registry.unload(id);

    expect(registry.list(id)).toEqual([]);
  });
});
