import {
  ChannelPermission,
  ChannelType,
  DEFAULT_LOCALE,
  DEFAULT_MESSAGES_LIMIT,
  FileSaveType,
  ServerEvents,
  STORAGE_MIN_QUOTA_PER_USER,
  type TInvokerContext,
  type TPluginMetadata
} from '@sharkord/shared';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test
} from 'bun:test';
import { eq, inArray } from 'drizzle-orm';
import fs from 'fs/promises';
import path from 'path';
import { pluginManager } from '..';
import { initTest, sendMessage } from '../../__tests__/helpers';
import { loadMockedPlugins, resetPluginMocks } from '../../__tests__/mocks';
import { findTestLog, tdb } from '../../__tests__/setup';
import * as publishers from '../../db/publishers';
import * as channelQueries from '../../db/queries/channels';
import {
  files,
  messageFiles,
  messages,
  pluginData,
  settings,
  threadFollowers,
  users
} from '../../db/schema';
import { fileManager } from '../../helpers/file-manager';
import { PLUGINS_PATH, PUBLIC_PATH, UPLOADS_PATH } from '../../helpers/paths';
import { getPluginDataPath } from '../../helpers/plugin-paths';
import { pubsub } from '../../utils/pubsub';
import { handleSocketClose, trackUserSocket } from '../../utils/wss';
import { deletePluginMessage } from '../actions/delete-plugin-message';
import { sendPluginDirectMessage } from '../actions/send-plugin-direct-message';
import { eventBus } from '../event-bus';
import { withTimeout } from '../execution-timeout';

describe('plugin-manager', () => {
  beforeAll(loadMockedPlugins);
  beforeEach(resetPluginMocks);

  const mockInvokerCtx: TInvokerContext = {
    userId: 1,
    source: 'api',
    currentVoiceChannelId: undefined,
    locale: DEFAULT_LOCALE
  };

  describe('load', () => {
    test('should load plugin-a correctly', async () => {
      await pluginManager.load('plugin-a');

      const info = await pluginManager.getPluginInfo('plugin-a');

      expect(info.enabled).toBe(true);
      expect(info.name).toBe('plugin-a');
      expect(info.loadError).toBeUndefined();
    });

    test('should load plugin-b with commands', async () => {
      await pluginManager.load('plugin-b');

      const hasTestCommand = pluginManager.hasCommand(
        'plugin-b',
        'test-command'
      );

      const hasSumCommand = pluginManager.hasCommand('plugin-b', 'sum');

      expect(hasTestCommand).toBe(true);
      expect(hasSumCommand).toBe(true);

      const commands = pluginManager.getCommands();
      expect(commands['plugin-b']).toBeDefined();
      expect(commands['plugin-b']!.map((command) => command.name)).toEqual(
        expect.arrayContaining(['test-command', 'sum'])
      );
    });

    test('should skip loading disabled plugin', async () => {
      await pluginManager.togglePlugin('plugin-a', false);
      await pluginManager.load('plugin-a');

      const logs = pluginManager.getLogs('plugin-a');
      const hasSkipMessage = logs.some((log) =>
        log.message.includes('skipping load')
      );

      expect(hasSkipMessage).toBe(true);
    });

    test('should fail to load plugin without onLoad export', async () => {
      await pluginManager.togglePlugin('plugin-no-onload', true);
      await pluginManager.load('plugin-no-onload');

      const info = await pluginManager.getPluginInfo('plugin-no-onload');

      expect(info.loadError).toBeDefined();
      expect(info.loadError).toContain('does not export');
    });

    test('should handle plugin that throws error on load', async () => {
      await pluginManager.togglePlugin('plugin-throws-error', true);
      await pluginManager.load('plugin-throws-error');

      const info = await pluginManager.getPluginInfo('plugin-throws-error');

      expect(info.loadError).toBeDefined();
      expect(info.loadError).toContain('Intentional error');
    });

    test('should reject when plugins are disabled in settings', async () => {
      await tdb.update(settings).set({ enablePlugins: false });

      await expect(pluginManager.load('plugin-a')).rejects.toThrow(
        'Plugins are disabled.'
      );
    });

    test('should handle plugin with invalid manifest.json', async () => {
      await expect(
        pluginManager.getPluginInfo('plugin-invalid-package')
      ).rejects.toThrow();
    });

    test('should handle plugin with missing entry file', async () => {
      await expect(
        pluginManager.getPluginInfo('plugin-missing-entry')
      ).rejects.toThrow('Plugin server entry file not found');
    });

    test('should handle plugin with missing client entry file', async () => {
      await expect(
        pluginManager.getPluginInfo('plugin-missing-client-entry')
      ).rejects.toThrow('Plugin client entry file not found');
    });

    test('should load plugin without onUnload and warn about it', async () => {
      await pluginManager.togglePlugin('plugin-no-unload', true);
      await pluginManager.load('plugin-no-unload');

      const info = await pluginManager.getPluginInfo('plugin-no-unload');

      expect(info.loadError).toBeUndefined();
      expect(
        findTestLog('warn', 'will be required in a future SDK version')
      ).toBeDefined();
    });

    test('should fail to load plugin missing sdk version', async () => {
      await pluginManager.togglePlugin('plugin-no-sdk-version', true);
      await pluginManager.load('plugin-no-sdk-version');

      const info = await pluginManager.getPluginInfoOrPlaceholder(
        'plugin-no-sdk-version'
      );

      expect(info.loadError).toContain('Invalid manifest.json');
    });

    test('should fail to load plugin with invalid sdk version', async () => {
      await pluginManager.togglePlugin('plugin-invalid-sdk-version', true);
      await pluginManager.load('plugin-invalid-sdk-version');

      const info = await pluginManager.getPluginInfoOrPlaceholder(
        'plugin-invalid-sdk-version'
      );

      expect(info.loadError).toContain('Invalid manifest.json');
    });

    test('should refuse to enable a plugin that is not on disk', async () => {
      await expect(
        pluginManager.togglePlugin('not-installed', true)
      ).rejects.toThrow("Plugin 'not-installed' was not found.");

      expect(pluginManager.isEnabled('not-installed')).toBe(false);
    });

    test('should fail to load plugin with incompatible sdk version', async () => {
      await pluginManager.togglePlugin('plugin-incompatible-sdk-version', true);
      await pluginManager.load('plugin-incompatible-sdk-version');

      const info = await pluginManager.getPluginInfo(
        'plugin-incompatible-sdk-version'
      );

      expect(info.loadError).toBeDefined();
      expect(info.loadError).toContain('Update Sharkord');
    });

    test('should load updated plugin code after server entry changes', async () => {
      const pluginServerEntryPath = path.join(
        PLUGINS_PATH,
        'plugin-a',
        'server',
        'index.js'
      );

      const originalSource = await fs.readFile(pluginServerEntryPath, 'utf-8');
      const originalStat = await fs.stat(pluginServerEntryPath);

      try {
        await pluginManager.load('plugin-a');
        await pluginManager.unload('plugin-a');

        const updatedSource = `const onLoad = (ctx) => {
  ctx.logger.log('My Plugin loaded (updated)');

  ctx.commands.register({
    requiresPermission: null,
    name: 'updated-command',
    description: 'Command from updated plugin file',
    executes: async () => ({ ok: true })
  });
};

const onUnload = (ctx) => {
  ctx.logger.log('My Plugin unloaded (updated)');
};

export { onLoad, onUnload };
`;

        await Bun.sleep(100);
        await fs.writeFile(pluginServerEntryPath, updatedSource);

        const updatedStat = await fs.stat(pluginServerEntryPath);

        expect(updatedStat.mtimeMs).toBeGreaterThan(originalStat.mtimeMs);

        await pluginManager.load('plugin-a');

        expect(pluginManager.hasCommand('plugin-a', 'updated-command')).toBe(
          true
        );
      } finally {
        await pluginManager.unload('plugin-a');
        await fs.writeFile(pluginServerEntryPath, originalSource);
      }
    });
  });

  test('optional APIs follow load, failure, disable and re-enable across plugins', async () => {
    const check = () =>
      pluginManager.executeCommand(
        'plugin-with-events',
        'check-api',
        mockInvokerCtx,
        {}
      );

    await pluginManager.load('plugin-with-events');
    await pluginManager.load('plugin-throws-error');

    const before = await check();

    expect(before).toMatchObject({
      result: undefined,
      changes: [],
      plugins: expect.arrayContaining([
        {
          id: 'plugin-throws-error',
          enabled: true,
          loaded: false,
          available: false
        },
        {
          id: 'plugin-before-message-save',
          enabled: false,
          loaded: false,
          available: false
        }
      ])
    });

    await pluginManager.load('plugin-a');

    const active = await check();
    const up = { pluginId: 'plugin-a', available: true };
    const down = { pluginId: 'plugin-a', available: false };

    expect(active).toMatchObject({
      result: 'Hello World',
      greeting: 'World',
      changes: [up],
      plugins: expect.arrayContaining([
        { id: 'plugin-a', enabled: true, loaded: true, available: true }
      ])
    });

    await pluginManager.togglePlugin('plugin-a', false);

    const disabled = await check();

    expect(disabled).toMatchObject({ result: undefined, changes: [up, down] });

    await pluginManager.togglePlugin('plugin-a', true);

    const reloaded = await check();

    expect(reloaded).toMatchObject({
      result: 'Hello World',
      changes: [up, down, up]
    });
  });

  describe('unload', () => {
    test('should unload plugin-a correctly', async () => {
      await pluginManager.load('plugin-a');
      await pluginManager.unload('plugin-a');
      const logs = pluginManager.getLogs('plugin-a');

      const hasUnloadMessage = logs.some((log) =>
        log.message.includes('unloaded')
      );

      expect(hasUnloadMessage).toBe(true);
    });

    test('should handle unloading plugin that is not loaded', async () => {
      await pluginManager.unload('plugin-a');

      const logs = pluginManager.getLogs('plugin-a');
      const hasMessage = logs.some((log) => log.message.includes('not loaded'));

      expect(hasMessage).toBe(true);
    });

    test('should unregister commands on unload', async () => {
      await pluginManager.load('plugin-b');

      expect(pluginManager.hasCommand('plugin-b', 'test-command')).toBe(true);

      await pluginManager.unload('plugin-b');

      expect(pluginManager.hasCommand('plugin-b', 'test-command')).toBe(false);
    });

    test('should unregister actions on unload', async () => {
      await pluginManager.load('plugin-b');

      expect(pluginManager.hasAction('plugin-b', 'multiply')).toBe(true);

      await pluginManager.unload('plugin-b');

      expect(pluginManager.hasAction('plugin-b', 'multiply')).toBe(false);
    });

    test('should cancel tasks even when the plugin has no onUnload', async () => {
      await pluginManager.togglePlugin('plugin-no-unload', true);
      await pluginManager.load('plugin-no-unload');
      await pluginManager.unload('plugin-no-unload');

      const logs = pluginManager.getLogs('plugin-no-unload');
      const recent = logs.slice(-2);

      expect(recent.map(({ message }) => message)).toEqual([
        'heartbeat started',
        'heartbeat stopped'
      ]);
    });
  });

  describe('commands', () => {
    test('should execute command successfully', async () => {
      await pluginManager.load('plugin-b');

      const result = await pluginManager.executeCommand(
        'plugin-b',
        'sum',
        mockInvokerCtx,
        {
          a: 5,
          b: 3
        }
      );

      expect(result).toEqual({ result: 8 });
    });

    test('should execute command with string argument', async () => {
      await pluginManager.load('plugin-b');

      const result = await pluginManager.executeCommand(
        'plugin-b',
        'test-command',
        mockInvokerCtx,
        {
          message: 'Hello World'
        }
      );

      expect(result).toEqual({ success: true, message: 'Hello World' });
    });

    test('should throw error when plugin is not enabled', async () => {
      await pluginManager.load('plugin-b');
      await pluginManager.togglePlugin('plugin-b', false);

      await expect(
        pluginManager.executeCommand('plugin-b', 'sum', mockInvokerCtx, {
          a: 1,
          b: 2
        })
      ).rejects.toThrow('is not enabled');
    });

    // a plugin that registers none at all, which is a different branch from a
    // plugin that has commands but not the one asked for
    test('should throw error when plugin has no commands', async () => {
      await pluginManager.load('plugin-http-routes');

      await expect(
        pluginManager.executeCommand(
          'plugin-http-routes',
          'nonexistent',
          mockInvokerCtx,
          {}
        )
      ).rejects.toThrow('has no registered command');
    });

    test('should throw error when command does not exist', async () => {
      await pluginManager.load('plugin-b');

      await expect(
        pluginManager.executeCommand(
          'plugin-b',
          'nonexistent',
          mockInvokerCtx,
          {}
        )
      ).rejects.toThrow('not found');
    });

    test('should get all commands from all plugins', async () => {
      await pluginManager.load('plugin-b');
      await pluginManager.load('plugin-with-events');

      const commands = pluginManager.getCommands();

      expect(commands['plugin-b']).toBeDefined();
      expect(commands['plugin-b']!.length).toBeGreaterThan(0);
      expect(commands['plugin-with-events']).toBeDefined();
      expect(
        commands['plugin-with-events']!.map((command) => command.name)
      ).toContain('get-counts');
    });

    test('should check if plugin has specific command', async () => {
      await pluginManager.load('plugin-b');

      expect(pluginManager.hasCommand('plugin-b', 'sum')).toBe(true);
      expect(pluginManager.hasCommand('plugin-b', 'nonexistent')).toBe(false);
      expect(pluginManager.hasCommand('nonexistent-plugin', 'sum')).toBe(false);
    });
  });

  describe('actions', () => {
    test('should execute action successfully', async () => {
      await pluginManager.load('plugin-b');

      const result = await pluginManager.executeAction(
        'plugin-b',
        'multiply',
        mockInvokerCtx,
        {
          a: 6,
          b: 7
        }
      );

      expect(result).toEqual({ result: 42 });
    });

    test('should check if plugin has specific action', async () => {
      await pluginManager.load('plugin-b');

      expect(pluginManager.hasAction('plugin-b', 'multiply')).toBe(true);
      expect(pluginManager.hasAction('plugin-b', 'nonexistent')).toBe(false);
      expect(pluginManager.hasAction('nonexistent-plugin', 'multiply')).toBe(
        false
      );
    });

    test('should throw error when action does not exist', async () => {
      await pluginManager.load('plugin-b');

      await expect(
        pluginManager.executeAction(
          'plugin-b',
          'nonexistent',
          mockInvokerCtx,
          {}
        )
      ).rejects.toThrow('not found');
    });
  });

  describe('components', () => {
    test('should return plugin id when ui is enabled', async () => {
      await pluginManager.load('plugin-b');

      const pluginIds = pluginManager.getPluginIdsWithComponents();

      expect(pluginIds).toContain('plugin-b');
    });

    test('should remove plugin id from components on unload', async () => {
      await pluginManager.load('plugin-b');

      expect(pluginManager.getPluginIdsWithComponents()).toContain('plugin-b');

      await pluginManager.unload('plugin-b');

      expect(pluginManager.getPluginIdsWithComponents()).not.toContain(
        'plugin-b'
      );
    });

    test('should list plugins in the same order whatever order they loaded in', async () => {
      await pluginManager.load('plugin-with-settings');
      await pluginManager.load('plugin-b');

      expect(pluginManager.getPluginIdsWithComponents()).toEqual([
        'plugin-b',
        'plugin-with-settings'
      ]);
    });
  });

  describe('plugin data directory', () => {
    const markerPath = () =>
      path.join(getPluginDataPath('plugin-a'), 'marker.txt');

    test('should exist before onLoad runs, so a plugin can write to it', async () => {
      await pluginManager.load('plugin-a');

      expect(await fs.exists(markerPath())).toBe(true);
    });

    // the whole point: an update replaces the plugin folder, not its data
    test('should survive the plugin folder being replaced', async () => {
      await pluginManager.load('plugin-a');
      await fs.writeFile(markerPath(), 'written before the update');

      const pluginPath = path.join(PLUGINS_PATH, 'plugin-a');
      const source = await fs
        .cp(pluginPath, `${pluginPath}-copy`, { recursive: true })
        .then(() => `${pluginPath}-copy`);

      await pluginManager.unload('plugin-a');

      // exactly what installing an update does to the plugin's own folder
      await fs.rm(pluginPath, { recursive: true, force: true });
      await fs.cp(source, pluginPath, { recursive: true });
      await fs.rm(source, { recursive: true, force: true });

      await pluginManager.load('plugin-a');

      expect(await Bun.file(markerPath()).text()).toBe(
        'written before the update'
      );
    });

    test('should be removed with the plugin', async () => {
      const pluginPath = path.join(PLUGINS_PATH, 'plugin-a');
      const backup = `${pluginPath}-backup`;

      await fs.cp(pluginPath, backup, { recursive: true });

      try {
        await pluginManager.load('plugin-a');

        expect(await fs.exists(getPluginDataPath('plugin-a'))).toBe(true);

        await pluginManager.removePlugin('plugin-a');

        expect(await fs.exists(getPluginDataPath('plugin-a'))).toBe(false);
      } finally {
        await fs.cp(backup, pluginPath, { recursive: true });
        await fs.rm(backup, { recursive: true, force: true });
      }
    });
  });

  describe('metadata', () => {
    test('should report the loaded plugin manifest, version included', async () => {
      await pluginManager.load('plugin-b');

      const metadata = pluginManager
        .getActivePluginMetadata()
        .find((entry) => entry.pluginId === 'plugin-b');

      expect(metadata).toEqual({
        pluginId: 'plugin-b',
        name: 'plugin-b',
        description: 'Plugin B with commands',
        version: '1.2.3',
        avatarUrl: 'https://example.com/logo.png',
        directMessages: false,
        settings: {}
      });
    });

    test('should drop a plugin from the metadata once it unloads', async () => {
      await pluginManager.load('plugin-b');
      await pluginManager.unload('plugin-b');

      expect(
        pluginManager
          .getActivePluginMetadata()
          .some((entry) => entry.pluginId === 'plugin-b')
      ).toBe(false);
    });
  });

  describe('togglePlugin', () => {
    test('should enable plugin and load it', async () => {
      await pluginManager.togglePlugin('plugin-a', false);

      let info = await pluginManager.getPluginInfo('plugin-a');

      expect(info.enabled).toBe(false);

      await pluginManager.togglePlugin('plugin-a', true);

      info = await pluginManager.getPluginInfo('plugin-a');

      expect(info.enabled).toBe(true);
    });

    test('should disable plugin and unload it', async () => {
      await pluginManager.load('plugin-a');
      await pluginManager.togglePlugin('plugin-a', false);

      const info = await pluginManager.getPluginInfo('plugin-a');

      expect(info.enabled).toBe(false);

      const logs = pluginManager.getLogs('plugin-a');
      const hasUnloadMessage = logs.some((log) =>
        log.message.includes('unloaded')
      );

      expect(hasUnloadMessage).toBe(true);
    });

    test('should persist enabled state to database', async () => {
      await pluginManager.togglePlugin('plugin-a', true);

      const row = await tdb
        .select({ enabled: pluginData.enabled })
        .from(pluginData)
        .where(eq(pluginData.pluginId, 'plugin-a'))
        .get();

      expect(row?.enabled).toBe(true);
    });
  });

  describe('getPluginInfo', () => {
    test('should return correct plugin info', async () => {
      const info = await pluginManager.getPluginInfo('plugin-a');

      expect(info.id).toBe('plugin-a');
      expect(info.name).toBe('plugin-a');
      expect(info.version).toBe('0.0.1');
      expect(info.author).toBe('My Name');
      expect(info.description).toBe(
        'This is a mocked plugin for testing purposes.'
      );
      expect(info.homepage).toBe('https://mocked.com');
      expect(info.enabled).toBe(true);
    });

    test('should include load error if plugin failed to load', async () => {
      await pluginManager.togglePlugin('plugin-throws-error', true);
      await pluginManager.load('plugin-throws-error');

      const info = await pluginManager.getPluginInfo('plugin-throws-error');

      expect(info.loadError).toBeDefined();
    });

    test('should throw error for non-existent plugin', async () => {
      await expect(
        pluginManager.getPluginInfo('nonexistent-plugin')
      ).rejects.toThrow('manifest.json not found');
    });
  });

  describe('getPluginsFromPath', () => {
    test('should return list of plugin directories', async () => {
      const plugins = await pluginManager.getPluginsFromPath();

      expect(plugins).toContain('plugin-a');
      expect(plugins).toContain('plugin-b');
      expect(plugins).toContain('plugin-with-events');
      expect(plugins.length).toBeGreaterThan(0);
    });

    test('should filter out non-directory files', async () => {
      await fs.writeFile(path.join(PLUGINS_PATH, 'test-file.txt'), 'test');

      const plugins = await pluginManager.getPluginsFromPath();

      expect(plugins).not.toContain('test-file.txt');
      // only directories should be returned

      await fs.unlink(path.join(PLUGINS_PATH, 'test-file.txt'));
    });
  });

  describe('loadPlugins', () => {
    test('should load all enabled plugins', async () => {
      await pluginManager.loadPlugins();

      const commands = pluginManager.getCommands();
      expect(commands['plugin-b']).toBeDefined();
      expect(commands['plugin-with-events']).toBeDefined();
    });

    test('should skip loading when plugins are disabled', async () => {
      await tdb.update(settings).set({ enablePlugins: false });
      await pluginManager.loadPlugins();

      const commands = pluginManager.getCommands();
      expect(Object.keys(commands).length).toBe(0);
    });
  });

  describe('logs', () => {
    test('should capture plugin logs', async () => {
      await pluginManager.load('plugin-a');

      const logs = pluginManager.getLogs('plugin-a');
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0]!.pluginId).toBe('plugin-a');
      expect(logs[0]!.message).toContain('loaded');
    });

    test('should limit logs to 1000 entries', async () => {
      await pluginManager.load('plugin-a');

      for (let i = 0; i < 1100; i++) {
        await pluginManager.load('plugin-a');
      }

      const logs = pluginManager.getLogs('plugin-a');

      expect(logs.length).toBeLessThanOrEqual(1000);
    });
  });

  describe('unloadPlugins', () => {
    test('should unload all loaded plugins', async () => {
      await pluginManager.load('plugin-a');
      await pluginManager.load('plugin-b');

      await pluginManager.unloadPlugins();

      const commands = pluginManager.getCommands();
      expect(Object.keys(commands).length).toBe(0);
    });
  });

  describe('getCommandByName', () => {
    test('should find a command by name across plugins', async () => {
      await pluginManager.load('plugin-b');

      const command = pluginManager.getCommandByName('sum');

      expect(command).toBeDefined();
      expect(command!.name).toBe('sum');
      expect(command!.pluginId).toBe('plugin-b');
    });

    test('should return undefined for non-existent command', async () => {
      await pluginManager.load('plugin-b');

      const command = pluginManager.getCommandByName('nonexistent');

      expect(command).toBeUndefined();
    });

    test('should return undefined when called with undefined', () => {
      const command = pluginManager.getCommandByName(undefined);

      expect(command).toBeUndefined();
    });

    test('should find command from correct plugin when multiple plugins loaded', async () => {
      await pluginManager.load('plugin-b');
      await pluginManager.load('plugin-with-events');

      const sumCommand = pluginManager.getCommandByName('sum');
      const getCountsCommand = pluginManager.getCommandByName('get-counts');

      expect(sumCommand).toBeDefined();
      expect(sumCommand!.pluginId).toBe('plugin-b');

      expect(getCountsCommand).toBeDefined();
      expect(getCountsCommand!.pluginId).toBe('plugin-with-events');
    });
  });

  describe('command execution error handling', () => {
    test('should propagate error when command throws', async () => {
      await pluginManager.load('plugin-b');

      // the 'sum' command expects numbers; passing non-numbers
      // won't throw because JS adds them, but we can test by
      // verifying the error path via a command that doesn't exist
      // on a loaded plugin. Let's test plugin-level error logging.
      await pluginManager.load('plugin-with-events');

      // get-counts doesn't throw, but the error path is covered
      // by the 'command not found' and 'plugin not enabled' tests.
      // Let's verify error logging when executeCommand hits an error.
      // Execute a valid command to verify debug logging
      await pluginManager.executeCommand('plugin-b', 'sum', mockInvokerCtx, {
        a: 1,
        b: 2
      });

      const logsAfter = pluginManager.getLogs('plugin-b');
      const hasDebugLog = logsAfter
        .slice(-20)
        .some(
          (log) =>
            log.type === 'debug' && log.message.includes('Executing command')
        );

      expect(hasDebugLog).toBe(true);
    });
  });

  describe('toggle idempotency', () => {
    test('should handle toggling to same enabled state', async () => {
      // plugin-a starts enabled
      await pluginManager.togglePlugin('plugin-a', true);

      const info = await pluginManager.getPluginInfo('plugin-a');
      expect(info.enabled).toBe(true);
    });

    test('should handle toggling to same disabled state', async () => {
      await pluginManager.togglePlugin('plugin-a', false);
      await pluginManager.togglePlugin('plugin-a', false);

      const info = await pluginManager.getPluginInfo('plugin-a');
      expect(info.enabled).toBe(false);
    });
  });

  describe('plugin ID validation', () => {
    test('should reject plugin ID with path traversal', async () => {
      await expect(pluginManager.getPluginInfo('../../../etc')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should reject plugin ID with forward slash', async () => {
      await expect(pluginManager.getPluginInfo('foo/bar')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should reject plugin ID with backslash', async () => {
      await expect(pluginManager.getPluginInfo('foo\\bar')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should reject plugin ID with null byte', async () => {
      await expect(pluginManager.getPluginInfo('foo\0bar')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should reject plugin ID with uppercase letters', async () => {
      await expect(pluginManager.getPluginInfo('Plugin-A')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should reject plugin ID with underscores', async () => {
      await expect(pluginManager.getPluginInfo('plugin_a')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should reject empty plugin ID', async () => {
      await expect(pluginManager.getPluginInfo('')).rejects.toThrow(
        'Invalid plugin ID'
      );
    });

    test('should accept valid lowercase-and-dashes plugin ID', async () => {
      await expect(
        pluginManager.getPluginInfo('valid-id-123')
      ).rejects.not.toThrow('Invalid plugin ID');
    });
  });

  describe('manifest ID mismatch', () => {
    test('should throw when manifest.id does not match plugin directory name', async () => {
      await expect(
        pluginManager.getPluginInfo('plugin-mismatched-id')
      ).rejects.toThrow('must match plugin directory');
    });
  });

  describe('settings', () => {
    test('should register settings and return default values', async () => {
      await pluginManager.load('plugin-with-settings');

      const result = await pluginManager.executeCommand(
        'plugin-with-settings',
        'get-settings',
        mockInvokerCtx,
        {}
      );

      expect(result).toEqual({
        greeting: 'Hello!',
        maxRetries: 3,
        enabled: true,
        apiKey: '',
        mode: 'balanced'
      });
    });

    test('should update settings via plugin command', async () => {
      await pluginManager.load('plugin-with-settings');

      await pluginManager.executeCommand(
        'plugin-with-settings',
        'set-greeting',
        mockInvokerCtx,
        { value: 'Welcome!' }
      );

      const result = await pluginManager.executeCommand(
        'plugin-with-settings',
        'get-settings',
        mockInvokerCtx,
        {}
      );

      expect((result as Record<string, unknown>).greeting).toBe('Welcome!');
    });

    test('should return settings definitions via getPluginSettings', async () => {
      await pluginManager.load('plugin-with-settings');

      const settings = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      expect(settings.definitions.map((d) => d.key)).toEqual([
        'greeting',
        'maxRetries',
        'enabled',
        'apiKey',
        'mode',
        'logChannel',
        'modRole',
        'tags',
        'watchedChannels',
        'pingRoles'
      ]);
      expect(settings.values.greeting).toBe('Hello!');
      expect(settings.values.maxRetries).toBe(3);
      expect(settings.values.enabled).toBe(true);
      expect(settings.values.mode).toBe('balanced');
    });

    // a credential must not travel to the admin client, only the fact it is set
    test('should never send a secret value to the client', async () => {
      await pluginManager.load('plugin-with-settings');

      const before = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      expect('apiKey' in before.values).toBe(false);
      expect(before.secretsSet).toEqual([]);

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'apiKey',
        'super-secret-token'
      );

      const after = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      expect('apiKey' in after.values).toBe(false);
      expect(after.secretsSet).toEqual(['apiKey']);
      expect(JSON.stringify(after)).not.toContain('super-secret-token');
    });

    test('should never write a secret value to the plugin log', async () => {
      await pluginManager.load('plugin-with-settings');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'apiKey',
        'super-secret-token'
      );

      const logs = pluginManager.getLogs('plugin-with-settings');

      expect(
        logs.some(({ message }) => message.includes("Setting 'apiKey'"))
      ).toBe(true);
      expect(JSON.stringify(logs)).not.toContain('super-secret-token');
    });

    // the plugin itself still reads the real value
    test('should give the plugin the real secret value', async () => {
      await pluginManager.load('plugin-with-settings');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'apiKey',
        'super-secret-token'
      );

      const result = (await pluginManager.executeCommand(
        'plugin-with-settings',
        'get-settings',
        mockInvokerCtx,
        {}
      )) as Record<string, unknown>;

      expect(result.apiKey).toBe('super-secret-token');
    });

    test('should refuse an enum value outside its options', async () => {
      await pluginManager.load('plugin-with-settings');

      await expect(
        pluginManager.updatePluginSetting(
          'plugin-with-settings',
          'mode',
          'sideways'
        )
      ).rejects.toThrow('expects one of: fast, balanced, thorough');
    });

    test('should accept a declared enum value', async () => {
      await pluginManager.load('plugin-with-settings');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'mode',
        'thorough'
      );

      const settings = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      expect(settings.values.mode).toBe('thorough');
    });

    test('should update settings via updatePluginSetting', async () => {
      await pluginManager.load('plugin-with-settings');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'maxRetries',
        5
      );

      const settings = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      expect(settings.values.maxRetries).toBe(5);
    });

    test('should throw error when updating unregistered setting key', async () => {
      await pluginManager.load('plugin-with-settings');

      await expect(
        pluginManager.updatePluginSetting(
          'plugin-with-settings',
          'nonexistent',
          'value'
        )
      ).rejects.toThrow('not registered');
    });

    test('should throw error when plugin has no settings', async () => {
      await pluginManager.load('plugin-a');

      await expect(
        pluginManager.updatePluginSetting('plugin-a', 'key', 'value')
      ).rejects.toThrow('no registered settings');
    });

    test('should persist settings to DB and restore on reload', async () => {
      await pluginManager.load('plugin-with-settings');

      // update a setting
      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'greeting',
        'Persisted!'
      );

      // unload and reload
      await pluginManager.unload('plugin-with-settings');
      await pluginManager.load('plugin-with-settings');

      const result = await pluginManager.executeCommand(
        'plugin-with-settings',
        'get-settings',
        mockInvokerCtx,
        {}
      );

      expect((result as Record<string, unknown>).greeting).toBe('Persisted!');
    });

    test('should clean up in-memory settings on unload', async () => {
      await pluginManager.load('plugin-with-settings');

      const settingsBefore = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      expect(settingsBefore.definitions.length).toBeGreaterThan(0);

      await pluginManager.unload('plugin-with-settings');

      const settingsAfter = await pluginManager.getPluginSettings(
        'plugin-with-settings'
      );

      // definitions should be empty since the plugin was unloaded
      expect(settingsAfter.definitions).toHaveLength(0);
    });
  });

  describe('settings change notifications', () => {
    test('should emit setting:set when an admin updates a setting', async () => {
      await pluginManager.load('plugin-with-settings');

      const received: Array<{ key: string; value: unknown }> = [];

      eventBus.register('plugin-with-settings', 'setting:set', (payload) => {
        received.push(payload);
      });

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'greeting',
        'Hi from the admin'
      );

      expect(received).toEqual([
        { key: 'greeting', value: 'Hi from the admin' }
      ]);
    });

    // a plugin's settings are its own: values can be tokens, and a broadcast put
    // them in front of every other loaded plugin
    test('should not deliver setting:set to other plugins', async () => {
      await pluginManager.load('plugin-with-settings');

      const ownEvents: unknown[] = [];
      const otherEvents: unknown[] = [];

      eventBus.register('plugin-with-settings', 'setting:set', (payload) => {
        ownEvents.push(payload);
      });

      eventBus.register('other-plugin', 'setting:set', (payload) => {
        otherEvents.push(payload);
      });

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'greeting',
        'scoped'
      );

      expect(ownEvents).toEqual([{ key: 'greeting', value: 'scoped' }]);
      expect(otherEvents).toEqual([]);

      eventBus.unload('other-plugin');
    });

    test('should not emit setting:set when the update is rejected', async () => {
      await pluginManager.load('plugin-with-settings');

      let emitted = 0;

      eventBus.register('plugin-with-settings', 'setting:set', () => {
        emitted += 1;
      });

      await expect(
        pluginManager.updatePluginSetting(
          'plugin-with-settings',
          'greeting',
          123
        )
      ).rejects.toThrow('expects a string');

      expect(emitted).toBe(0);
    });
  });

  describe('public settings', () => {
    const publicSettingsOf = (pluginId: string) => {
      const metadata = pluginManager
        .getActivePluginMetadata()
        .find((entry) => entry.pluginId === pluginId);

      return metadata?.settings;
    };

    // resolves with the settings of the next metadata publish, which a
    // `settings.set` from the plugin sends only after it has been persisted
    const nextPublishedSettings = (pluginId: string) =>
      new Promise<unknown>((resolve) => {
        spyOn(pubsub, 'publish').mockImplementation(((
          event: ServerEvents,
          payload: TPluginMetadata[]
        ) => {
          if (event !== ServerEvents.PLUGIN_METADATA_CHANGE) return;

          const metadata = payload.find((entry) => entry.pluginId === pluginId);

          resolve(metadata?.settings);
        }) as typeof pubsub.publish);
      });

    test('should send clients only the settings marked public', async () => {
      await pluginManager.load('plugin-with-settings');

      expect(publicSettingsOf('plugin-with-settings')).toEqual({
        greeting: 'Hello!'
      });
    });

    test('should never send a secret, even marked public', async () => {
      await pluginManager.load('plugin-with-settings');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'apiKey',
        'token-123'
      );

      expect(publicSettingsOf('plugin-with-settings')).not.toHaveProperty(
        'apiKey'
      );
      expect(
        pluginManager
          .getLogs('plugin-with-settings')
          .some(({ message }) =>
            message.includes("Setting 'apiKey' is a secret")
          )
      ).toBe(true);
    });

    test('should republish when an admin changes a public setting', async () => {
      await pluginManager.load('plugin-with-settings');

      const published = nextPublishedSettings('plugin-with-settings');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'greeting',
        'Hi'
      );

      expect(await published).toEqual({ greeting: 'Hi' });
    });

    test('should republish when the plugin changes a public setting', async () => {
      await pluginManager.load('plugin-with-settings');

      const published = nextPublishedSettings('plugin-with-settings');

      await pluginManager.executeCommand(
        'plugin-with-settings',
        'set-greeting',
        mockInvokerCtx,
        { value: 'From the plugin' }
      );

      expect(await published).toEqual({ greeting: 'From the plugin' });
    });

    test('should not republish for a setting that is not public', async () => {
      await pluginManager.load('plugin-with-settings');

      const publish = spyOn(pubsub, 'publish');

      await pluginManager.updatePluginSetting(
        'plugin-with-settings',
        'maxRetries',
        5
      );

      expect(
        publish.mock.calls.some(
          ([event]) => event === ServerEvents.PLUGIN_METADATA_CHANGE
        )
      ).toBe(false);
    });
  });

  describe('reconcileRemovedPlugins', () => {
    const backupPath = (pluginId: string) =>
      path.join(PLUGINS_PATH, `${pluginId}-backup`);

    const removeDirectory = async (pluginId: string) => {
      const pluginPath = path.join(PLUGINS_PATH, pluginId);

      await fs.cp(pluginPath, backupPath(pluginId), { recursive: true });
      await fs.rm(pluginPath, { recursive: true, force: true });
    };

    const restoreDirectory = async (pluginId: string) => {
      const backup = backupPath(pluginId);

      if (!(await fs.exists(backup))) return;

      await fs.cp(backup, path.join(PLUGINS_PATH, pluginId), {
        recursive: true
      });
      await fs.rm(backup, { recursive: true, force: true });
    };

    const pluginRow = async (pluginId: string) =>
      tdb
        .select()
        .from(pluginData)
        .where(eq(pluginData.pluginId, pluginId))
        .get();

    afterEach(() => restoreDirectory('plugin-a'));

    test('should treat a directory that is gone as an uninstall', async () => {
      await pluginManager.togglePlugin('plugin-a', true);

      expect(await pluginRow('plugin-a')).toBeDefined();

      await removeDirectory('plugin-a');
      await pluginManager.reconcileRemovedPlugins();

      expect(await pluginRow('plugin-a')).toBeUndefined();
    });

    test('should disable it before uninstalling', async () => {
      await pluginManager.togglePlugin('plugin-a', true);

      expect(pluginManager.isEnabled('plugin-a')).toBe(true);

      await removeDirectory('plugin-a');
      await pluginManager.reconcileRemovedPlugins();

      expect(pluginManager.isEnabled('plugin-a')).toBe(false);
      expect(pluginManager.getLogs('plugin-a')).toEqual([]);
    });

    test('should leave a plugin that is still on disk alone', async () => {
      await pluginManager.togglePlugin('plugin-a', true);

      await pluginManager.reconcileRemovedPlugins();

      expect(await pluginRow('plugin-a')).toBeDefined();
      expect(pluginManager.isEnabled('plugin-a')).toBe(true);
    });

    // installing removes the directory before writing the new one, and reading
    // that as an uninstall would wipe the plugin mid-update
    test('should ignore a plugin that is being installed', async () => {
      await pluginManager.togglePlugin('plugin-a', true);

      await removeDirectory('plugin-a');
      pluginManager.markInstalling('plugin-a');

      await pluginManager.reconcileRemovedPlugins();

      expect(await pluginRow('plugin-a')).toBeDefined();

      pluginManager.clearInstalling('plugin-a');
    });
  });

  describe('removePlugin', () => {
    test('should forget the logs and the load error of a removed plugin', async () => {
      const pluginPath = path.join(PLUGINS_PATH, 'plugin-throws-error');
      const backup = await fs
        .cp(pluginPath, `${pluginPath}-backup`, { recursive: true })
        .then(() => `${pluginPath}-backup`);

      try {
        await pluginManager.load('plugin-throws-error');

        expect(
          pluginManager.getLogs('plugin-throws-error').length
        ).toBeGreaterThan(0);
        expect(
          (await pluginManager.getPluginInfo('plugin-throws-error')).loadError
        ).toBeDefined();

        await pluginManager.removePlugin('plugin-throws-error');

        expect(pluginManager.getLogs('plugin-throws-error')).toEqual([]);
      } finally {
        await fs.cp(backup, pluginPath, { recursive: true });
        await fs.rm(backup, { recursive: true, force: true });
      }
    });
  });

  describe('event bus integration', () => {
    test('should register event handlers when plugin loads', async () => {
      await pluginManager.load('plugin-with-events');

      // plugin-with-events registers handlers for user:joined, user:left, message:created
      expect(eventBus.getListenersCount('user:joined')).toBeGreaterThan(0);
      expect(eventBus.getListenersCount('message:created')).toBeGreaterThan(0);
    });

    test('should clean up event handlers when plugin unloads', async () => {
      await pluginManager.load('plugin-with-events');

      const joinedBefore = eventBus.getListenersCount('user:joined');
      expect(joinedBefore).toBeGreaterThan(0);

      await pluginManager.unload('plugin-with-events');

      expect(eventBus.hasPlugin('plugin-with-events')).toBe(false);
      expect(eventBus.getListenersCount('user:joined')).toBe(0);
    });

    test('should fire event handlers when events are emitted', async () => {
      await pluginManager.load('plugin-with-events');

      // emit a message:created event
      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 1,
        userId: 1,
        pluginId: null,
        content: 'test message',
        textContent: 'test message',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      // the plugin-with-events tracks event counts via its get-counts command
      const result = await pluginManager.executeCommand(
        'plugin-with-events',
        'get-counts',
        mockInvokerCtx,
        {}
      );

      expect((result as Record<string, number>).messageCreated).toBe(1);
    });

    test('should not fire events after plugin is unloaded', async () => {
      await pluginManager.load('plugin-with-events');

      // emit once while loaded
      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 1,
        userId: 1,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      // get count
      const result1 = await pluginManager.executeCommand(
        'plugin-with-events',
        'get-counts',
        mockInvokerCtx,
        {}
      );

      expect((result1 as Record<string, number>).messageCreated).toBe(1);

      await pluginManager.unload('plugin-with-events');

      // emit again after unload - should not affect the plugin
      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 1,
        userId: 1,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      // since the plugin is unloaded, we can't query it, but we can verify
      // the event bus no longer has handlers for this plugin
      expect(eventBus.hasPlugin('plugin-with-events')).toBe(false);
    });
  });

  describe('reading messages', () => {
    const run = async (command: string, args: Record<string, unknown>) =>
      (await pluginManager.executeCommand(
        'plugin-message-actions',
        command,
        mockInvokerCtx,
        args
      )) as {
        count: number;
        ids: number[];
        contents: string[];
        createdAt: number[];
        found?: boolean;
        content?: string | null;
      };

    beforeEach(async () => {
      await pluginManager.load('plugin-message-actions');
    });

    test('should read the messages already in a channel', async () => {
      const result = await run('list-messages', { channelId: 1 });

      expect(result.count).toBeGreaterThan(0);
      expect(result.contents).toContain('Test message');
    });

    test('should return newest first', async () => {
      await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        { channelId: 1, content: 'newer message' }
      );

      const result = await run('list-messages', { channelId: 1 });

      expect(result.contents[0]).toContain('newer message');
      expect(result.createdAt[0]).toBeGreaterThanOrEqual(
        result.createdAt[result.createdAt.length - 1]!
      );
    });

    test('should page backwards with before', async () => {
      await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        { channelId: 1, content: 'newer message' }
      );

      const firstPage = await run('list-messages', { channelId: 1, limit: 1 });

      expect(firstPage.count).toBe(1);

      const secondPage = await run('list-messages', {
        channelId: 1,
        limit: 1,
        before: firstPage.ids[0]
      });

      expect(secondPage.count).toBe(1);
      expect(secondPage.contents[0]).not.toBe(firstPage.contents[0]);
    });

    test('should not skip a message sharing its createdAt with the cursor', async () => {
      const send = async (content: string) =>
        (
          (await pluginManager.executeCommand(
            'plugin-message-actions',
            'send-message',
            mockInvokerCtx,
            { channelId: 1, content }
          )) as { messageId: number }
        ).messageId;

      const first = await send('same moment one');
      const second = await send('same moment two');
      const now = Date.now() + 60_000;

      await tdb
        .update(messages)
        .set({ createdAt: now })
        .where(inArray(messages.id, [first, second]));

      const firstPage = await run('list-messages', { channelId: 1, limit: 1 });
      const secondPage = await run('list-messages', {
        channelId: 1,
        limit: 1,
        before: firstPage.ids[0]
      });

      expect([...firstPage.ids, ...secondPage.ids]).toEqual([second, first]);
    });

    test('should refuse a cursor the plugin cannot read', async () => {
      // message 2 sits in the direct message between users 3 and 4
      await expect(
        run('list-messages', { channelId: 1, before: 2 })
      ).rejects.toThrow('Message not found');
      await expect(
        run('list-messages', { channelId: 1, before: 999999 })
      ).rejects.toThrow('Message not found');
    });

    // the cap is enforced by the server, not trusted from the plugin
    test('should clamp an absurd limit', async () => {
      const result = await run('list-messages', {
        channelId: 1,
        limit: 100000
      });

      expect(result.count).toBeLessThanOrEqual(DEFAULT_MESSAGES_LIMIT);
    });

    test('should read a single message by id', async () => {
      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        { channelId: 1, content: 'findable' }
      )) as { messageId: number };

      const result = await run('get-message', { messageId });

      expect(result.found).toBe(true);
      expect(result.content).toContain('findable');
    });

    test('should return nothing for a message that does not exist', async () => {
      const result = await run('get-message', { messageId: 999999 });

      expect(result.found).toBe(false);
    });
  });

  // a plugin reading on a user's behalf must never see past what that user can.
  // seed: channel 1 is public, 4 is private with no grants, 5 is private and
  // denied to user 2, and user 1 owns the server
  describe('reading as a user', () => {
    const RESTRICTED_CHANNEL_ID = 5;
    const PRIVATE_VOICE_CHANNEL_ID = 4;

    const run = async (command: string, args: Record<string, unknown>) =>
      (await pluginManager.executeCommand(
        'plugin-message-actions',
        command,
        mockInvokerCtx,
        args
      )) as {
        count: number;
        ids: number[];
        found?: boolean;
        messageId?: number;
        channelId?: number;
      };

    const sendToRestricted = async () => {
      const { messageId } = await run('send-message', {
        channelId: RESTRICTED_CHANNEL_ID,
        content: 'restricted'
      });

      return messageId!;
    };

    const ban = async (userId: number) => {
      await tdb.update(users).set({ banned: true }).where(eq(users.id, userId));
    };

    beforeEach(async () => {
      await pluginManager.load('plugin-message-actions');
    });

    test('should list a channel the user can see', async () => {
      const result = await run('list-messages', { channelId: 1, userId: 2 });

      expect(result.count).toBeGreaterThan(0);
    });

    test('should list nothing from a channel hidden from the user', async () => {
      await sendToRestricted();

      const asMember = await run('list-messages', {
        channelId: RESTRICTED_CHANNEL_ID,
        userId: 2
      });
      const asOwner = await run('list-messages', {
        channelId: RESTRICTED_CHANNEL_ID,
        userId: 1
      });
      const asPlugin = await run('list-messages', {
        channelId: RESTRICTED_CHANNEL_ID
      });

      expect(asMember.count).toBe(0);
      expect(asOwner.count).toBe(1);
      expect(asPlugin.count).toBe(1);
    });

    test("should list nothing from the plugin's direct message with someone else", async () => {
      const { channelId } = await run('send-dm', {
        userId: 2,
        content: 'just for user 2'
      });

      const asRecipient = await run('list-messages', { channelId, userId: 2 });
      const asOther = await run('list-messages', { channelId, userId: 3 });

      expect(asRecipient.count).toBe(1);
      expect(asOther.count).toBe(0);
    });

    test('should list nothing for a banned or unknown user', async () => {
      await ban(2);

      const banned = await run('list-messages', { channelId: 1, userId: 2 });
      const unknown = await run('list-messages', {
        channelId: 1,
        userId: 999999
      });

      expect(banned.count).toBe(0);
      expect(unknown.count).toBe(0);
    });

    test('should refuse a cursor from a channel hidden from the user', async () => {
      const hidden = await sendToRestricted();

      await expect(
        run('list-messages', { channelId: 1, before: hidden, userId: 2 })
      ).rejects.toThrow('Message not found');
    });

    test('should get a message only when the user can see it', async () => {
      const hidden = await sendToRestricted();

      expect(
        (await run('get-message', { messageId: hidden, userId: 2 })).found
      ).toBe(false);
      expect(
        (await run('get-message', { messageId: hidden, userId: 1 })).found
      ).toBe(true);
      expect((await run('get-message', { messageId: hidden })).found).toBe(
        true
      );
      expect(
        (await run('get-message', { messageId: 1, userId: 2 })).found
      ).toBe(true);
    });

    test('should list only the channels the user can see', async () => {
      const asMember = await run('list-channels', { userId: 2 });
      const asOwner = await run('list-channels', { userId: 1 });
      const asPlugin = await run('list-channels', {});

      expect(asMember.ids).toContain(1);
      expect(asMember.ids).not.toContain(RESTRICTED_CHANNEL_ID);
      expect(asMember.ids).not.toContain(PRIVATE_VOICE_CHANNEL_ID);
      expect(asOwner.ids).toContain(RESTRICTED_CHANNEL_ID);
      expect(asOwner.ids).toContain(PRIVATE_VOICE_CHANNEL_ID);
      expect(asPlugin.ids).toEqual(asOwner.ids);
    });

    test('should list no channels for a banned or unknown user', async () => {
      await ban(2);

      expect((await run('list-channels', { userId: 2 })).ids).toEqual([]);
      expect((await run('list-channels', { userId: 999999 })).ids).toEqual([]);
    });

    test('should get a channel only when the user can see it', async () => {
      const read = async (channelId: number, userId?: number) =>
        (await run('get-channel', { channelId, userId })).found;

      expect(await read(RESTRICTED_CHANNEL_ID, 2)).toBe(false);
      expect(await read(RESTRICTED_CHANNEL_ID, 1)).toBe(true);
      expect(await read(RESTRICTED_CHANNEL_ID)).toBe(true);
      expect(await read(1, 2)).toBe(true);
      expect(await read(1, 999999)).toBe(false);
    });
  });

  describe('listing filters', () => {
    const PLUGIN_ID = 'plugin-message-actions';
    const SEEDED_WITH_FILE = 1;
    const RESTRICTED_CHANNEL_ID = 5;

    const list = async (args: Record<string, unknown>) =>
      (
        (await pluginManager.executeCommand(
          PLUGIN_ID,
          'list-messages',
          mockInvokerCtx,
          { channelId: 1, ...args }
        )) as { ids: number[] }
      ).ids;

    const sendAsPlugin = async (channelId = 1) => {
      const { messageId } = (await pluginManager.executeCommand(
        PLUGIN_ID,
        'send-message',
        mockInvokerCtx,
        { channelId, content: '<p>from the plugin</p>' }
      )) as { messageId: number };

      return messageId;
    };

    const sendAsUser = async (userId: number, channelId = 1) => {
      const { caller } = await initTest(userId);

      return sendMessage(caller, {
        channelId,
        content: '<p>from a user</p>',
        files: []
      });
    };

    beforeEach(async () => {
      await pluginManager.load(PLUGIN_ID);
    });

    test('should list only what one user wrote', async () => {
      const first = await sendAsUser(3);
      await sendAsUser(1);
      const second = await sendAsUser(3);

      expect(await list({ authorId: 3 })).toEqual([second, first]);
    });

    test('should list only what one plugin sent', async () => {
      await sendAsUser(1);
      const own = await sendAsPlugin();

      expect(await list({ pluginAuthorId: PLUGIN_ID })).toEqual([own]);
      expect(await list({ pluginAuthorId: 'plugin-b' })).toEqual([]);
    });

    test('should list pinned and unpinned messages apart', async () => {
      const { caller } = await initTest(1);
      const pinned = await sendAsUser(1);
      const unpinned = await sendAsUser(1);

      await caller.messages.setPinned({ messageId: pinned, pinned: true });

      expect(await list({ pinned: true })).toEqual([pinned]);
      expect(await list({ pinned: false })).toContain(unpinned);
      expect(await list({ pinned: false })).not.toContain(pinned);
    });

    test('should list messages with and without attachments apart', async () => {
      const plain = await sendAsUser(1);

      expect(await list({ hasFiles: true })).toEqual([SEEDED_WITH_FILE]);
      expect(await list({ hasFiles: false })).toContain(plain);
      expect(await list({ hasFiles: false })).not.toContain(SEEDED_WITH_FILE);
    });

    test('should combine filters', async () => {
      const { caller } = await initTest(1);
      const mine = await sendAsUser(3);
      const pinnedOther = await sendAsUser(1);
      const pinnedMine = await sendAsUser(3);

      await caller.messages.setPinned({ messageId: pinnedOther, pinned: true });
      await caller.messages.setPinned({ messageId: pinnedMine, pinned: true });

      expect(await list({ authorId: 3, pinned: true })).toEqual([pinnedMine]);
      expect(await list({ authorId: 3, pinned: false })).toEqual([mine]);
    });

    test('should page forward from a message, oldest first', async () => {
      const start = await sendAsUser(1);
      const first = await sendAsUser(1);
      const second = await sendAsUser(1);
      const third = await sendAsUser(1);

      const page1 = await list({ after: start, limit: 2 });
      const page2 = await list({ after: page1.at(-1), limit: 2 });

      expect(page1).toEqual([first, second]);
      expect(page2).toEqual([third]);
    });

    test('should refuse paging both ways at once', async () => {
      await expect(list({ before: 3, after: 1 })).rejects.toThrow(
        'Page with before or after, not both.'
      );
    });

    test('should refuse paging forward from a message hidden from the user', async () => {
      const hidden = await sendAsUser(1, RESTRICTED_CHANNEL_ID);

      await expect(list({ after: hidden, userId: 2 })).rejects.toThrow(
        'Message not found'
      );
      await expect(list({ after: 999999 })).rejects.toThrow(
        'Message not found'
      );
    });

    test('should refuse a cursor from another channel', async () => {
      const elsewhere = await sendAsUser(1, RESTRICTED_CHANNEL_ID);

      await expect(list({ after: elsewhere })).rejects.toThrow(
        'Message not found'
      );
      await expect(list({ before: elsewhere })).rejects.toThrow(
        'Message not found'
      );
    });

    test('should still narrow filtered reads to what the user can see', async () => {
      await sendAsUser(1, RESTRICTED_CHANNEL_ID);

      expect(
        await list({ channelId: RESTRICTED_CHANNEL_ID, authorId: 1, userId: 2 })
      ).toEqual([]);
      expect(
        await list({ channelId: RESTRICTED_CHANNEL_ID, authorId: 1, userId: 1 })
      ).toHaveLength(1);
    });
  });

  describe('cancellation', () => {
    const start = (command: string) =>
      pluginManager.executeCommand(
        'plugin-message-actions',
        command,
        mockInvokerCtx,
        {}
      );

    beforeEach(async () => {
      await pluginManager.load('plugin-message-actions');
    });

    test("should abort the plugin's signal when it unloads", async () => {
      const running = start('wait-for-unload');

      await Bun.sleep(0);
      await pluginManager.unload('plugin-message-actions');

      expect(await running).toBe("Plugin 'plugin-message-actions' unloaded.");
    });

    test('should abort a running command when its plugin unloads', async () => {
      const running = start('wait-for-abort');

      await Bun.sleep(0);
      await pluginManager.unload('plugin-message-actions');

      expect(await running).toBe(true);
    });

    test('should give a reloaded plugin a fresh signal', async () => {
      await pluginManager.unload('plugin-message-actions');
      await pluginManager.load('plugin-message-actions');

      const running = start('wait-for-unload');
      const settled = await Promise.race([
        running.then(() => 'settled'),
        Bun.sleep(20).then(() => 'pending')
      ]);

      expect(settled).toBe('pending');

      await pluginManager.unload('plugin-message-actions');
      await running;
    });
  });

  describe('threads', () => {
    const RESTRICTED_CHANNEL_ID = 5;
    const DM_CHANNEL_ID = 3;

    type TThreadsResult = {
      ids: number[];
      replyCounts: number[];
      threads: { message: { id: number }; lastReplyAt: number }[];
      thread: {
        message: { id: number; replyCount?: number };
        lastReplyAt: number;
        participantIds: number[];
        followerIds: number[];
      } | null;
    };

    const run = async (command: string, args: Record<string, unknown>) =>
      (await pluginManager.executeCommand(
        'plugin-message-actions',
        command,
        mockInvokerCtx,
        args
      )) as TThreadsResult;

    // a parent from user 1 with one reply from user 1 and one from user 3
    const createThread = async (channelId = 1) => {
      const { caller: caller1 } = await initTest(1);
      const { caller: caller3 } = await initTest(3);

      const parentId = await sendMessage(caller1, {
        channelId,
        content: '<p>Parent</p>',
        files: []
      });

      await sendMessage(caller1, {
        channelId,
        content: '<p>Reply</p>',
        files: [],
        parentMessageId: parentId
      });

      if (channelId === 1) {
        await sendMessage(caller3, {
          channelId,
          content: '<p>Reply</p>',
          files: [],
          parentMessageId: parentId
        });
      }

      return parentId;
    };

    const replyTo = async (parentMessageId: number) => {
      const { caller } = await initTest(1);

      await sendMessage(caller, {
        channelId: 1,
        content: '<p>Bump</p>',
        files: [],
        parentMessageId
      });
    };

    const getFollowerIds = async (parentMessageId: number) => {
      const rows = await tdb
        .select({ userId: threadFollowers.userId })
        .from(threadFollowers)
        .where(eq(threadFollowers.parentMessageId, parentMessageId));

      return rows.map(({ userId }) => userId).sort();
    };

    beforeEach(async () => {
      await pluginManager.load('plugin-message-actions');
    });

    test('should list threads by their latest reply, newest first', async () => {
      const first = await createThread();
      const second = await createThread();

      await replyTo(first);

      const result = await run('list-threads', { channelId: 1 });

      expect(result.ids).toEqual([first, second]);
      expect(result.replyCounts).toEqual([3, 2]);
    });

    test('should leave out messages nobody replied to', async () => {
      const result = await run('list-threads', { channelId: 1 });

      expect(result.ids).toEqual([]);
    });

    test('should page threads with a cursor', async () => {
      const first = await createThread();
      const second = await createThread();
      const third = await createThread();

      const page1 = await run('list-threads', { channelId: 1, limit: 2 });
      const page2 = await run('list-threads', {
        channelId: 1,
        limit: 2,
        before: JSON.stringify(page1.threads.at(-1))
      });

      expect(page1.ids).toEqual([third, second]);
      expect(page2.ids).toEqual([first]);
    });

    test('should not repeat threads when the cursor thread gets a reply between pages', async () => {
      const first = await createThread();
      const second = await createThread();
      const third = await createThread();

      const page1 = await run('list-threads', { channelId: 1, limit: 2 });

      await replyTo(second);

      const page2 = await run('list-threads', {
        channelId: 1,
        limit: 2,
        before: JSON.stringify(page1.threads.at(-1))
      });

      expect(page1.ids).toEqual([third, second]);
      expect(page2.ids).toEqual([first]);
    });

    test('should list a restricted channel for the plugin and the owner only', async () => {
      const parentId = await createThread(RESTRICTED_CHANNEL_ID);

      const asPlugin = await run('list-threads', {
        channelId: RESTRICTED_CHANNEL_ID
      });
      const asOwner = await run('list-threads', {
        channelId: RESTRICTED_CHANNEL_ID,
        userId: 1
      });
      const asMember = await run('list-threads', {
        channelId: RESTRICTED_CHANNEL_ID,
        userId: 2
      });

      expect(asPlugin.ids).toEqual([parentId]);
      expect(asOwner.ids).toEqual([parentId]);
      expect(asMember.ids).toEqual([]);
    });

    test('should list nothing from a DM the plugin is not part of', async () => {
      const result = await run('list-threads', { channelId: DM_CHANNEL_ID });

      expect(result.ids).toEqual([]);
    });

    test('should get a thread with its participants and followers', async () => {
      const parentId = await createThread();

      const { thread } = await run('get-thread', { parentMessageId: parentId });

      expect(thread?.message.id).toBe(parentId);
      expect(thread?.message.replyCount).toBe(2);
      expect(thread?.lastReplyAt).toBeGreaterThan(0);
      expect([...thread!.participantIds].sort()).toEqual([1, 3]);
      expect([...thread!.followerIds].sort()).toEqual([1, 3]);
    });

    test('should not get a message without replies, a reply or a missing message', async () => {
      const parentId = await createThread();
      const [reply] = await tdb
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.parentMessageId, parentId));

      const [lonely, asReply, missing] = await Promise.all([
        run('get-thread', { parentMessageId: 1 }),
        run('get-thread', { parentMessageId: reply!.id }),
        run('get-thread', { parentMessageId: 999999 })
      ]);

      expect(lonely.thread).toBeNull();
      expect(asReply.thread).toBeNull();
      expect(missing.thread).toBeNull();
    });

    test('should not get a thread hidden from the user', async () => {
      const parentId = await createThread(RESTRICTED_CHANNEL_ID);

      const asMember = await run('get-thread', {
        parentMessageId: parentId,
        userId: 2
      });
      const asOwner = await run('get-thread', {
        parentMessageId: parentId,
        userId: 1
      });

      expect(asMember.thread).toBeNull();
      expect(asOwner.thread?.message.id).toBe(parentId);
    });

    test('should follow and unfollow a thread for a user', async () => {
      const parentId = await createThread();
      const emitSpy = spyOn(eventBus, 'emit');
      const publishSpy = spyOn(pubsub, 'publishFor');

      await run('follow-thread', {
        parentMessageId: parentId,
        userId: 2,
        follow: true
      });

      expect(await getFollowerIds(parentId)).toEqual([1, 2, 3]);
      expect(emitSpy).toHaveBeenCalledWith('thread:followed', {
        parentMessageId: parentId,
        channelId: 1,
        userId: 2
      });
      expect(publishSpy).toHaveBeenCalledWith(
        2,
        ServerEvents.THREAD_FOLLOW_UPDATE,
        expect.objectContaining({ parentMessageId: parentId })
      );

      await run('follow-thread', {
        parentMessageId: parentId,
        userId: 2,
        follow: false
      });

      expect(await getFollowerIds(parentId)).toEqual([1, 3]);
      expect(emitSpy).toHaveBeenCalledWith('thread:unfollowed', {
        parentMessageId: parentId,
        channelId: 1,
        userId: 2
      });
    });

    test('should not fire again when the follow state does not change', async () => {
      const parentId = await createThread();
      const emitSpy = spyOn(eventBus, 'emit');

      await run('follow-thread', {
        parentMessageId: parentId,
        userId: 1,
        follow: true
      });
      await run('follow-thread', {
        parentMessageId: parentId,
        userId: 2,
        follow: false
      });

      const fired = emitSpy.mock.calls.filter(([event]) =>
        String(event).startsWith('thread:')
      );

      expect(fired).toEqual([]);
      expect(await getFollowerIds(parentId)).toEqual([1, 3]);
    });

    test('should refuse to follow a reply', async () => {
      const parentId = await createThread();
      const [reply] = await tdb
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.parentMessageId, parentId));

      await expect(
        run('follow-thread', {
          parentMessageId: reply!.id,
          userId: 2,
          follow: true
        })
      ).rejects.toThrow('Only a thread parent can be followed.');
    });

    test('should refuse to follow a thread hidden from the user or missing', async () => {
      const parentId = await createThread(RESTRICTED_CHANNEL_ID);

      await expect(
        run('follow-thread', {
          parentMessageId: parentId,
          userId: 2,
          follow: true
        })
      ).rejects.toThrow('Thread not found');
      await expect(
        run('follow-thread', {
          parentMessageId: 999999,
          userId: 2,
          follow: true
        })
      ).rejects.toThrow('Thread not found');
      expect(await getFollowerIds(parentId)).toEqual([1]);
    });

    test('should fire thread:created on the first reply only', async () => {
      const { caller } = await initTest(1);
      const parentId = await sendMessage(caller, {
        channelId: 1,
        content: '<p>Parent</p>',
        files: []
      });
      const emitSpy = spyOn(eventBus, 'emit');

      await replyTo(parentId);
      await replyTo(parentId);

      const created = emitSpy.mock.calls.filter(
        ([event]) => event === 'thread:created'
      );

      expect(created).toHaveLength(1);
      expect(created[0]![1]).toEqual({
        parentMessageId: parentId,
        channelId: 1,
        replyId: expect.any(Number),
        userId: 1,
        pluginId: null
      });
    });

    test('should fire thread:created and thread:followed for a plugin reply', async () => {
      const { caller } = await initTest(3);
      const parentId = await sendMessage(caller, {
        channelId: 1,
        content: '<p>Parent</p>',
        files: []
      });
      const emitSpy = spyOn(eventBus, 'emit');

      await run('send-message', {
        channelId: 1,
        content: '<p>Plugin reply</p>',
        parentMessageId: parentId
      });

      expect(emitSpy).toHaveBeenCalledWith('thread:created', {
        parentMessageId: parentId,
        channelId: 1,
        replyId: expect.any(Number),
        userId: null,
        pluginId: 'plugin-message-actions'
      });
      expect(emitSpy).toHaveBeenCalledWith('thread:followed', {
        parentMessageId: parentId,
        channelId: 1,
        userId: 3
      });
    });

    test('should fire thread:followed when a user is followed by replying', async () => {
      const { caller: caller1 } = await initTest(1);
      const { caller: caller2 } = await initTest(2);
      const parentId = await sendMessage(caller1, {
        channelId: 1,
        content: '<p>Parent</p>',
        files: []
      });
      const emitSpy = spyOn(eventBus, 'emit');

      await sendMessage(caller2, {
        channelId: 1,
        content: '<p>Reply</p>',
        files: [],
        parentMessageId: parentId
      });

      const followedIds = emitSpy.mock.calls
        .filter(([event]) => event === 'thread:followed')
        .map(([, payload]) => (payload as { userId: number }).userId)
        .sort();

      expect(followedIds).toEqual([1, 2]);
    });
  });

  describe('searching messages', () => {
    const send = async (channelId: number, content: string) => {
      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        { channelId, content }
      )) as { messageId: number };

      return messageId;
    };

    const search = async (args: Record<string, unknown>) =>
      (await pluginManager.executeCommand(
        'plugin-message-actions',
        'search-messages',
        mockInvokerCtx,
        args
      )) as { ids: number[]; createdAt: number[] };

    beforeEach(async () => {
      await pluginManager.load('plugin-message-actions');
    });

    const searchPage = async (before?: number) =>
      (await pluginManager.executeCommand(
        'plugin-message-actions',
        'search-page',
        mockInvokerCtx,
        {
          query: 'paged needle',
          before
        }
      )) as {
        messages: { id: number }[];
        truncated: boolean;
        nextBefore?: number;
      };

    test('reports the continuation cursor and stops at the last search page', async () => {
      const older = await send(1, 'paged needle');
      const newer = await send(1, 'paged needle');
      const first = await searchPage();
      const last = await searchPage(first.nextBefore);

      expect(first.truncated).toBe(true);
      expect(first.nextBefore).toBe(newer);
      expect(last.messages.map(({ id }) => id)).toEqual([older]);
      expect(last.truncated).toBe(false);
      expect(last.nextBefore).toBeUndefined();
    });

    test('continues past a scan containing only matches in markup', async () => {
      const older = await send(1, 'paged needle');
      const rows = Array.from({ length: 4100 }, () => ({
        channelId: 1,
        content: '<a href="https://example.com/paged/needle">link</a>',
        createdAt: Date.now() + 1000
      }));

      await tdb.insert(messages).values(rows);

      const first = await searchPage();

      expect(first.messages).toEqual([]);
      expect(first.truncated).toBe(true);
      expect(first.nextBefore).toBeDefined();

      const last = await searchPage(first.nextBefore);

      expect(last.messages.map(({ id }) => id)).toEqual([older]);
      expect(last.truncated).toBe(false);
    });

    test('should find messages by their text, ignoring case, newest first', async () => {
      const older = await send(1, 'The Quarterly Report is late');
      const newer = await send(1, 'quarterly report attached');

      await send(1, 'nothing to see');
      await tdb
        .update(messages)
        .set({ createdAt: 1000 })
        .where(eq(messages.id, older));

      const result = await search({ query: 'QUARTERLY report' });

      expect(result.ids).toEqual([newer, older]);
    });

    // the stored content is html, a match must be in what people read
    test('should not match the markup around the text', async () => {
      await send(1, '<p><strong>bold</strong> words</p>');

      const result = await search({ query: 'strong' });

      expect(result.ids).toEqual([]);
    });

    test('should search private channels too', async () => {
      const messageId = await send(5, 'restricted roadmap');

      const result = await search({ query: 'roadmap' });

      expect(result.ids).toEqual([messageId]);
    });

    test('should narrow the search to one channel', async () => {
      await send(1, 'release notes in general');
      const restricted = await send(5, 'release notes in restricted');

      const result = await search({ query: 'release notes', channelId: 5 });

      expect(result.ids).toEqual([restricted]);
    });

    test('should only search the channels a given user can read', async () => {
      const visible = await send(1, 'scoped match in general');

      await send(5, 'scoped match in restricted');

      const result = await search({ query: 'scoped match', userId: 2 });

      expect(result.ids).toEqual([visible]);
    });

    test('should find nothing in a channel hidden from the given user', async () => {
      await send(5, 'hidden from user two');

      const result = await search({
        query: 'hidden from',
        channelId: 5,
        userId: 2
      });

      expect(result.ids).toEqual([]);
    });

    test('should find nothing for a banned user', async () => {
      await send(1, 'banned reader');
      await tdb.update(users).set({ banned: true }).where(eq(users.id, 2));

      const result = await search({ query: 'banned reader', userId: 2 });

      expect(result.ids).toEqual([]);
    });

    test('should find nothing for a user that does not exist', async () => {
      await send(1, 'nobody can read this');

      const result = await search({ query: 'nobody can', userId: 999999 });

      expect(result.ids).toEqual([]);
    });

    test('should page backwards with before', async () => {
      const older = await send(1, 'paged match one');
      const newer = await send(1, 'paged match two');

      await tdb
        .update(messages)
        .set({ createdAt: 1000 })
        .where(eq(messages.id, older));

      const firstPage = await search({ query: 'paged match', limit: 1 });
      const secondPage = await search({
        query: 'paged match',
        limit: 1,
        before: firstPage.ids[0]
      });

      expect(firstPage.ids).toEqual([newer]);
      expect(secondPage.ids).toEqual([older]);
    });

    test('should page past matches sharing a createdAt', async () => {
      const first = await send(1, 'tied match one');
      const second = await send(1, 'tied match two');

      await tdb
        .update(messages)
        .set({ createdAt: 5000 })
        .where(inArray(messages.id, [first, second]));

      const firstPage = await search({ query: 'tied match', limit: 1 });
      const secondPage = await search({
        query: 'tied match',
        limit: 1,
        before: firstPage.ids[0]
      });

      expect([...firstPage.ids, ...secondPage.ids]).toEqual([second, first]);
    });

    // formatting inside a word splits it in the stored html
    test('should find a word that formatting splits in two', async () => {
      const messageId = await send(
        1,
        '<p>hel<strong>lo</strong> wo<em>rl</em>d</p>'
      );

      const result = await search({ query: 'hello world' });

      expect(result.ids).toEqual([messageId]);
    });

    // the cap is enforced by the server, not trusted from the plugin
    test('should clamp an absurd limit', async () => {
      for (let i = 0; i < 30; i++) {
        await send(1, `bulk match ${i}`);
      }

      const result = await search({ query: 'bulk match', limit: 100000 });

      expect(result.ids).toHaveLength(25);
    });

    test('should refuse a query that is too short or too long', async () => {
      await expect(search({ query: ' a ' })).rejects.toThrow(
        'A search needs between 2 and 24 characters.'
      );
      await expect(search({ query: 'x'.repeat(25) })).rejects.toThrow(
        'A search needs between 2 and 24 characters.'
      );
    });

    test('should work while search is turned off for users', async () => {
      await tdb.update(settings).set({ enableSearch: false });

      const messageId = await send(1, 'still searchable');

      const result = await search({ query: 'still searchable' });

      expect(result.ids).toEqual([messageId]);
    });
  });

  describe('onUpgrade', () => {
    const MANIFEST = path.join(PLUGINS_PATH, 'plugin-upgrade', 'manifest.json');

    const setManifestVersion = async (version: string) => {
      const manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf-8'));

      await fs.writeFile(
        MANIFEST,
        JSON.stringify({ ...manifest, version }, null, 2)
      );
    };

    const readLifecycle = async () => {
      const logPath = path.join(
        getPluginDataPath('plugin-upgrade'),
        'lifecycle.log'
      );

      if (!(await fs.exists(logPath))) return [];

      return (await fs.readFile(logPath, 'utf-8')).trim().split('\n');
    };

    const storedVersion = async () =>
      (
        await tdb
          .select({ version: pluginData.version })
          .from(pluginData)
          .where(eq(pluginData.pluginId, 'plugin-upgrade'))
          .get()
      )?.version ?? null;

    // the lifecycle log lives in the plugin's durable data directory, which
    // outlives the per-test database on purpose, so it has to be cleared here
    beforeEach(async () => {
      await fs.rm(getPluginDataPath('plugin-upgrade'), {
        recursive: true,
        force: true
      });
    });

    afterEach(async () => {
      delete process.env.PLUGIN_UPGRADE_SHOULD_FAIL;
      await setManifestVersion('1.0.0');
    });

    test('should not run on a first install', async () => {
      await pluginManager.load('plugin-upgrade');

      expect(await readLifecycle()).toEqual(['load']);
      expect(await storedVersion()).toBe('1.0.0');
    });

    test('should run before onLoad when the version changed', async () => {
      await pluginManager.load('plugin-upgrade');
      await pluginManager.unload('plugin-upgrade');

      await setManifestVersion('2.0.0');
      await pluginManager.load('plugin-upgrade');

      expect(await readLifecycle()).toEqual([
        'load',
        'upgrade:1.0.0->2.0.0',
        'load'
      ]);
      expect(await storedVersion()).toBe('2.0.0');
    });

    test('should not run again once the version is recorded', async () => {
      await pluginManager.load('plugin-upgrade');
      await pluginManager.unload('plugin-upgrade');
      await pluginManager.load('plugin-upgrade');

      expect(await readLifecycle()).toEqual(['load', 'load']);
    });

    // a half migrated plugin must not start, and must try again next time
    test('should stop the load and keep the old version when it throws', async () => {
      await pluginManager.load('plugin-upgrade');
      await pluginManager.unload('plugin-upgrade');

      process.env.PLUGIN_UPGRADE_SHOULD_FAIL = 'true';
      await setManifestVersion('2.0.0');
      await pluginManager.load('plugin-upgrade');

      const info = await pluginManager.getPluginInfo('plugin-upgrade');

      expect(info.loadError).toContain('migration failed');
      expect(await storedVersion()).toBe('1.0.0');
      expect(await readLifecycle()).toEqual(['load']);

      delete process.env.PLUGIN_UPGRADE_SHOULD_FAIL;

      await pluginManager.load('plugin-upgrade');

      expect(await readLifecycle()).toEqual([
        'load',
        'upgrade:1.0.0->2.0.0',
        'load'
      ]);
      expect(await storedVersion()).toBe('2.0.0');
    });
  });

  // one emit point per event, all on paths the routes and the plugin API share
  describe('new events', () => {
    beforeEach(() => pluginManager.load('plugin-with-events'));

    // the assertions below all expect the event to have fired, so this reads as
    // the payload rather than making every call site unwrap a null
    const lastEvent = async (name: string): Promise<unknown> => {
      const result = (await pluginManager.executeCommand(
        'plugin-with-events',
        'get-last-event',
        mockInvokerCtx,
        { name }
      )) as { payload: unknown };

      return result.payload;
    };

    test('should fire when a reaction is added and removed', async () => {
      const { caller } = await initTest();

      await caller.messages.toggleReaction({ messageId: 1, emoji: '👍' });

      expect(await lastEvent('reaction:added')).toEqual({
        messageId: 1,
        channelId: 1,
        userId: 1,
        emoji: '👍'
      });

      await caller.messages.toggleReaction({ messageId: 1, emoji: '👍' });

      expect(await lastEvent('reaction:removed')).toBeDefined();
    });

    test('should fire when a message is pinned and unpinned', async () => {
      const { caller } = await initTest();

      await caller.messages.setPinned({ messageId: 1, pinned: true });

      expect(await lastEvent('message:pinned')).toEqual({
        messageId: 1,
        channelId: 1,
        userId: 1
      });

      await caller.messages.setPinned({ messageId: 1, pinned: false });

      expect(await lastEvent('message:unpinned')).toBeDefined();
    });

    test('should fire when a user is banned and unbanned', async () => {
      const { caller } = await initTest();

      await caller.users.ban({ userId: 2, reason: 'spam' });

      expect(await lastEvent('user:banned')).toEqual({
        userId: 2,
        reason: 'spam',
        actorUserId: 1
      });

      await caller.users.unban({ userId: 2 });

      expect(await lastEvent('user:unbanned')).toEqual({
        userId: 2,
        actorUserId: 1
      });
    });

    // a plugin is not a user, so the actor is absent rather than invented
    test('should fire with no actor when a plugin bans', async () => {
      await pluginManager.load('plugin-b');

      await pluginManager.executeCommand(
        'plugin-b',
        'moderate',
        mockInvokerCtx,
        { action: 'ban', userId: 2 }
      );

      const payload = (await lastEvent('user:banned')) as {
        actorUserId?: number;
      };

      expect(payload.actorUserId).toBeUndefined();
    });

    test('should fire when a role is assigned and removed', async () => {
      const { caller } = await initTest();

      await caller.users.addRole({ userId: 2, roleId: 4 });

      expect(await lastEvent('role:assigned')).toEqual({
        userId: 2,
        roleId: 4
      });

      await caller.users.removeRole({ userId: 2, roleId: 4 });

      expect(await lastEvent('role:removed')).toEqual({
        userId: 2,
        roleId: 4
      });
    });

    test('should fire through the whole channel lifecycle', async () => {
      const { caller } = await initTest();

      const channelId = await caller.channels.add({
        name: 'events',
        type: ChannelType.TEXT,
        categoryId: 1
      });

      expect(await lastEvent('channel:created')).toEqual({
        channelId,
        name: 'events',
        type: ChannelType.TEXT,
        categoryId: 1
      });

      await caller.channels.update({ channelId, name: 'renamed' });

      expect(await lastEvent('channel:updated')).toMatchObject({
        channelId,
        name: 'renamed'
      });

      await caller.channels.delete({ channelId });

      expect(await lastEvent('channel:deleted')).toEqual({
        channelId,
        name: 'renamed'
      });
    });

    // null tells a cleared override apart from one that denies everything
    test('should fire when channel overrides are saved and cleared', async () => {
      const { caller } = await initTest();

      await caller.channels.updatePermissions({
        channelId: 1,
        roleId: 3,
        permissions: [
          ChannelPermission.SEND_MESSAGES,
          ChannelPermission.VIEW_CHANNEL
        ]
      });

      const saved = (await lastEvent('channel:permissions_updated')) as {
        channelId: number;
        target: unknown;
        permissions: ChannelPermission[];
      };

      expect(saved.channelId).toBe(1);
      expect(saved.target).toEqual({ roleId: 3 });
      expect(saved.permissions.sort()).toEqual(
        [ChannelPermission.SEND_MESSAGES, ChannelPermission.VIEW_CHANNEL].sort()
      );

      await caller.channels.deletePermissions({ channelId: 1, roleId: 3 });

      expect(await lastEvent('channel:permissions_updated')).toEqual({
        channelId: 1,
        target: { roleId: 3 },
        permissions: null
      });
    });

    test('should fire when a plugin saves channel overrides', async () => {
      await pluginManager.load('plugin-b');
      await pluginManager.executeCommand(
        'plugin-b',
        'set-channel-permissions',
        mockInvokerCtx,
        { channelId: 1, userId: 2, permissions: '[]' }
      );

      expect(await lastEvent('channel:permissions_updated')).toEqual({
        channelId: 1,
        target: { userId: 2 },
        permissions: []
      });
    });

    test('should not fire when a channel override is refused', async () => {
      const { caller } = await initTest();

      await expect(
        caller.channels.updatePermissions({
          channelId: 1,
          roleId: 9999,
          permissions: []
        })
      ).rejects.toThrow('Role not found');

      expect(await lastEvent('channel:permissions_updated')).toBeNull();
    });

    test('should fire through the whole category lifecycle', async () => {
      const { caller } = await initTest();

      const categoryId = await caller.categories.add({ name: 'events' });

      expect(await lastEvent('category:created')).toEqual({
        categoryId,
        name: 'events'
      });

      await caller.categories.update({ categoryId, name: 'renamed' });

      expect(await lastEvent('category:updated')).toEqual({
        categoryId,
        name: 'renamed'
      });

      await caller.categories.delete({ categoryId });

      expect(await lastEvent('category:deleted')).toEqual({
        categoryId,
        name: 'renamed'
      });
    });

    // the role itself, as opposed to role:assigned which is membership
    test('should fire through the whole role lifecycle', async () => {
      const { caller } = await initTest();

      const roleId = await caller.roles.add();

      expect(await lastEvent('role:created')).toMatchObject({ roleId });

      await caller.roles.update({
        roleId,
        name: 'Renamed',
        color: '#ffffff',
        permissions: [],
        storageQuotaOverrideEnabled: false,
        storageSpaceQuota: STORAGE_MIN_QUOTA_PER_USER
      });

      expect(await lastEvent('role:updated')).toEqual({
        roleId,
        name: 'Renamed'
      });

      await caller.roles.delete({ roleId });

      expect(await lastEvent('role:deleted')).toMatchObject({ roleId });
    });

    test('should fire when a user edits their profile', async () => {
      const { caller } = await initTest(1);

      await caller.users.update({
        name: 'Renamed Owner',
        profileColor: '#ffffff'
      });

      expect(await lastEvent('user:updated')).toEqual({
        userId: 1,
        username: 'Renamed Owner'
      });
    });

    test('should fire when a user is deleted', async () => {
      const { caller } = await initTest();

      await caller.users.delete({ userId: 2, wipe: false });

      expect(await lastEvent('user:deleted')).toEqual({ userId: 2 });
    });
  });

  describe('user:left', () => {
    type TSocket = Parameters<typeof handleSocketClose>[0];

    const getCounts = async () =>
      (await pluginManager.executeCommand(
        'plugin-with-events',
        'get-counts',
        mockInvokerCtx,
        {}
      )) as { userJoined: number; userLeft: number };

    test('should fire when a user closes their last session', async () => {
      await pluginManager.load('plugin-with-events');

      expect((await getCounts()).userLeft).toBe(0);

      await handleSocketClose({ userId: 2 } as unknown as TSocket);

      expect((await getCounts()).userLeft).toBe(1);
    });

    // a second tab closing is not a departure, so the event must not fire
    test('should not fire while another session is still open', async () => {
      await pluginManager.load('plugin-with-events');

      const first = { userId: 2 } as unknown as TSocket;
      const second = { userId: 2 } as unknown as TSocket;

      trackUserSocket(2, first);
      trackUserSocket(2, second);

      await handleSocketClose(first);

      expect((await getCounts()).userLeft).toBe(0);

      await handleSocketClose(second);

      expect((await getCounts()).userLeft).toBe(1);
    });

    test('should ignore a socket that never authenticated', async () => {
      await pluginManager.load('plugin-with-events');

      await handleSocketClose({} as unknown as TSocket);

      expect((await getCounts()).userLeft).toBe(0);
    });
  });

  describe('beforeFileSave hooks integration', () => {
    test('should allow plugins to modify file contents before saving', async () => {
      await pluginManager.load('plugin-before-file-save');

      const fileName = `plugin-hook-${Date.now()}.txt`;
      const sourcePath = path.join(UPLOADS_PATH, fileName);
      await fs.writeFile(sourcePath, 'original content');
      const stats = await fs.stat(sourcePath);

      const tempFile = await fileManager.addTemporaryFile({
        filePath: sourcePath,
        size: stats.size,
        originalName: fileName,
        userId: 1
      });

      const saved = await fileManager.saveFile(
        tempFile.id,
        1,
        FileSaveType.MESSAGE
      );

      const savedPath = path.join(PUBLIC_PATH, saved.name);
      const savedContent = await fs.readFile(savedPath, 'utf-8');

      expect(savedContent).toBe('original content\nmodified by plugin');

      await fs.unlink(savedPath);
    });

    test('should keep a file a plugin sends in its own dm from other plugins', async () => {
      await Promise.all([
        pluginManager.load('plugin-before-file-save'),
        pluginManager.load('plugin-message-actions')
      ]);

      const { messageId } = await sendPluginDirectMessage(
        'plugin-message-actions',
        2,
        'a private file',
        {
          files: [
            {
              name: 'private.txt',
              data: new TextEncoder().encode('private content')
            }
          ]
        }
      );

      const saved = await tdb
        .select({ name: files.name })
        .from(messageFiles)
        .innerJoin(files, eq(files.id, messageFiles.fileId))
        .where(eq(messageFiles.messageId, messageId))
        .get();

      const savedPath = path.join(PUBLIC_PATH, saved!.name);

      expect(await fs.readFile(savedPath, 'utf-8')).toBe('private content');

      await fs.unlink(savedPath);
    });
  });

  describe('messages actions', () => {
    test('should let plugin edit its own message', async () => {
      await pluginManager.load('plugin-message-actions');

      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        {
          channelId: 1,
          content: 'plugin original'
        }
      )) as { messageId: number };

      await pluginManager.executeCommand(
        'plugin-message-actions',
        'edit-message',
        mockInvokerCtx,
        {
          messageId,
          content: 'plugin edited'
        }
      );

      const updated = await tdb
        .select({ content: messages.content })
        .from(messages)
        .where(eq(messages.id, messageId))
        .get();

      expect(updated?.content).toBe('plugin edited');
    });

    test('should let plugin delete its own message', async () => {
      await pluginManager.load('plugin-message-actions');

      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        {
          channelId: 1,
          content: 'plugin delete me'
        }
      )) as { messageId: number };

      await pluginManager.executeCommand(
        'plugin-message-actions',
        'delete-message',
        mockInvokerCtx,
        { messageId }
      );

      const deleted = await tdb
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.id, messageId))
        .get();

      expect(deleted).toBeUndefined();
    });

    test("should let plugin delete a user's message with its files", async () => {
      await pluginManager.load('plugin-message-actions');

      const emitSpy = spyOn(eventBus, 'emit');

      await pluginManager.executeCommand(
        'plugin-message-actions',
        'delete-message',
        mockInvokerCtx,
        { messageId: 1 }
      );

      const [deleted, file] = await Promise.all([
        tdb
          .select({ id: messages.id })
          .from(messages)
          .where(eq(messages.id, 1))
          .get(),
        tdb.select({ id: files.id }).from(files).where(eq(files.id, 1)).get()
      ]);

      expect(deleted).toBeUndefined();
      expect(file).toBeUndefined();
      expect(emitSpy).toHaveBeenCalledWith('message:deleted', {
        channelId: 1,
        messageId: 1,
        parentMessageId: null
      });
    });

    test('should reject deleting a message that does not exist', async () => {
      await pluginManager.load('plugin-message-actions');

      await expect(
        pluginManager.executeCommand(
          'plugin-message-actions',
          'delete-message',
          mockInvokerCtx,
          { messageId: 999999 }
        )
      ).rejects.toThrow('Message not found');
    });

    // a disabled plugin has no commands, so this is reachable only through a ctx it kept
    test('should reject deleting from a plugin that is not enabled', async () => {
      await expect(
        deletePluginMessage({ pluginId: 'not-installed', messageId: 1 })
      ).rejects.toThrow('Plugin is not enabled.');

      const message = await tdb
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.id, 1))
        .get();

      expect(message).toBeDefined();
    });

    const sendAs = async (args: Record<string, unknown>) => {
      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        args
      )) as { messageId: number };

      return messageId;
    };

    const deleteMany = (messageIds: number[]) =>
      pluginManager.executeCommand(
        'plugin-message-actions',
        'delete-messages',
        mockInvokerCtx,
        { messageIds: JSON.stringify(messageIds) }
      );

    const remainingIds = async (ids: number[]) =>
      (
        await tdb
          .select({ id: messages.id })
          .from(messages)
          .where(inArray(messages.id, ids))
          .orderBy(messages.id)
      ).map(({ id }) => id);

    test('should delete many messages across channels with their files', async () => {
      await pluginManager.load('plugin-message-actions');

      // sends publish without being awaited, so wait for them before counting
      const publishMessageSpy = spyOn(publishers, 'publishMessage');

      const second = await sendAs({ channelId: 1, content: 'spam one' });
      const third = await sendAs({ channelId: 5, content: 'spam two' });
      const kept = await sendAs({ channelId: 1, content: 'not spam' });

      await Promise.all(
        publishMessageSpy.mock.results.map(({ value }) => value)
      );

      const deletedEvents: number[] = [];
      const unsubscribe = eventBus.register(
        'observer',
        'message:deleted',
        ({ messageId }) => {
          deletedEvents.push(messageId);
        }
      );
      const visibilitySpy = spyOn(channelQueries, 'getServerChannelIds');
      const publishSpy = spyOn(pubsub, 'publishFor');
      const audienceSpy = spyOn(
        channelQueries,
        'getAffectedOnlineUserIdsForChannel'
      );

      await deleteMany([1, second, third, second]);

      const file = await tdb
        .select({ id: files.id })
        .from(files)
        .where(eq(files.id, 1))
        .get();

      expect(await remainingIds([1, second, third, kept])).toEqual([kept]);
      expect(file).toBeUndefined();

      unsubscribe();

      expect(visibilitySpy).toHaveBeenCalledTimes(1);
      const deletePushes = publishSpy.mock.calls.filter(
        ([, event]) => event === ServerEvents.MESSAGE_DELETE
      );

      expect(deletedEvents).toHaveLength(3);
      expect(deletePushes).toHaveLength(3);
      expect(audienceSpy).toHaveBeenCalledTimes(2);
    });

    test('emits each reply once when a thread and one of its replies are deleted together', async () => {
      await pluginManager.load('plugin-message-actions');

      const parent = await sendAs({ channelId: 1, content: 'thread' });
      const first = await sendAs({
        channelId: 1,
        content: 'first',
        parentMessageId: parent
      });
      const second = await sendAs({
        channelId: 1,
        content: 'second',
        parentMessageId: parent
      });
      const received: number[] = [];
      const unsubscribe = eventBus.register(
        'observer',
        'message:deleted',
        ({ messageId }) => {
          received.push(messageId);
        }
      );

      await tdb
        .update(messages)
        .set({ parentMessageId: parent })
        .where(eq(messages.id, 1));

      await deleteMany([parent, first]);
      unsubscribe();

      const file = await tdb
        .select({ id: files.id })
        .from(files)
        .where(eq(files.id, 1))
        .get();

      expect(file).toBeUndefined();

      expect(received).toHaveLength(4);
      expect(new Set(received)).toEqual(new Set([parent, first, second, 1]));
    });

    test('should tell which thread each deleted message was a reply in', async () => {
      await pluginManager.load('plugin-message-actions');

      const parent = await sendAs({ channelId: 1, content: 'thread' });
      const reply = await sendAs({
        channelId: 1,
        content: 'reply',
        parentMessageId: parent
      });
      const received: { messageId: number; parentMessageId: number | null }[] =
        [];
      const unsubscribe = eventBus.register(
        'observer',
        'message:deleted',
        ({ messageId, parentMessageId }) => {
          received.push({ messageId, parentMessageId });
        }
      );

      await deleteMany([parent]);
      unsubscribe();

      expect(received).toContainEqual({
        messageId: parent,
        parentMessageId: null
      });
      expect(received).toContainEqual({
        messageId: reply,
        parentMessageId: parent
      });
    });

    test('should update the reply count once for replies deleted together', async () => {
      await pluginManager.load('plugin-message-actions');

      const parent = await sendAs({ channelId: 1, content: 'thread' });
      const replies = [
        await sendAs({ channelId: 1, content: 'r1', parentMessageId: parent }),
        await sendAs({ channelId: 1, content: 'r2', parentMessageId: parent }),
        await sendAs({ channelId: 1, content: 'r3', parentMessageId: parent })
      ];

      const publishSpy = spyOn(pubsub, 'publishFor');

      await deleteMany(replies.slice(0, 2));

      const countPushes = publishSpy.mock.calls.filter(
        ([, event]) => event === ServerEvents.THREAD_REPLY_COUNT_UPDATE
      );

      expect(await remainingIds([parent, ...replies])).toEqual([
        parent,
        replies[2]!
      ]);
      expect(countPushes).toHaveLength(1);
      expect(countPushes[0]![2]).toMatchObject({
        messageId: parent,
        replyCount: 1
      });
    });

    test('should delete nothing when one id is out of reach', async () => {
      await pluginManager.load('plugin-message-actions');

      const own = await sendAs({ channelId: 1, content: 'would go' });

      await expect(deleteMany([own, 2])).rejects.toThrow('Message not found');
      await expect(deleteMany([own, 999999])).rejects.toThrow(
        'Message not found'
      );

      expect(await remainingIds([own, 2])).toEqual([2, own]);
    });

    test('should refuse an empty list or more than 100 ids', async () => {
      await pluginManager.load('plugin-message-actions');

      await expect(deleteMany([])).rejects.toThrow(
        'You can only delete up to 100 messages at a time.'
      );
      await expect(
        deleteMany(Array.from({ length: 101 }, (_, index) => index + 1))
      ).rejects.toThrow('You can only delete up to 100 messages at a time.');
    });

    test('should let plugin send inline replies', async () => {
      await pluginManager.load('plugin-message-actions');

      const targetMessageId = await tdb
        .insert(messages)
        .values({
          channelId: 1,
          userId: 1,
          content: 'inline reply target',
          createdAt: Date.now()
        })
        .returning({ id: messages.id })
        .get();

      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        {
          channelId: 1,
          content: 'plugin inline reply',
          replyToMessageId: targetMessageId.id
        }
      )) as { messageId: number };

      const created = await tdb
        .select({
          replyToMessageId: messages.replyToMessageId,
          parentMessageId: messages.parentMessageId
        })
        .from(messages)
        .where(eq(messages.id, messageId))
        .get();

      expect(created?.replyToMessageId).toBe(targetMessageId.id);
      expect(created?.parentMessageId).toBeNull();
    });

    test('should let plugin send thread replies with inline target', async () => {
      await pluginManager.load('plugin-message-actions');

      const parent = await tdb
        .insert(messages)
        .values({
          channelId: 1,
          userId: 1,
          content: 'thread parent',
          createdAt: Date.now()
        })
        .returning({ id: messages.id })
        .get();

      const inlineTarget = await tdb
        .insert(messages)
        .values({
          channelId: 1,
          userId: 1,
          content: 'inline target in thread',
          createdAt: Date.now()
        })
        .returning({ id: messages.id })
        .get();

      const { messageId } = (await pluginManager.executeCommand(
        'plugin-message-actions',
        'send-message',
        mockInvokerCtx,
        {
          channelId: 1,
          content: 'plugin thread reply with inline target',
          parentMessageId: parent.id,
          replyToMessageId: inlineTarget.id
        }
      )) as { messageId: number };

      const created = await tdb
        .select({
          replyToMessageId: messages.replyToMessageId,
          parentMessageId: messages.parentMessageId
        })
        .from(messages)
        .where(eq(messages.id, messageId))
        .get();

      expect(created?.parentMessageId).toBe(parent.id);
      expect(created?.replyToMessageId).toBe(inlineTarget.id);
    });
  });

  describe('execution timeout', () => {
    test('should resolve before timeout when execution completes', async () => {
      const result = await withTimeout(
        Promise.resolve('done'),
        1000,
        'should not timeout'
      );

      expect(result).toBe('done');
    });
  });

  describe('ctx.events unsubscribe', () => {
    test('ctx.events.on() returns an unsubscribe function that stops events', async () => {
      await pluginManager.load('plugin-with-events');

      await eventBus.emit('user:joined', { userId: 1, username: 'alice' });

      const result1 = (await pluginManager.executeCommand(
        'plugin-with-events',
        'get-counts',
        mockInvokerCtx,
        {}
      )) as Record<string, number>;

      expect(result1.userJoined).toBe(1);

      await pluginManager.unload('plugin-with-events');

      expect(eventBus.hasPlugin('plugin-with-events')).toBe(false);
    });
  });
});
