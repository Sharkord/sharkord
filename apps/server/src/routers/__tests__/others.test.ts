import {
  ActivityLogType,
  DEFAULT_RATE_LIMITERS,
  MetricsRange,
  OWNER_ROLE_ID,
  Permission,
  RATE_LIMIT_MIN_GLOBAL_REQUESTS,
  RATE_LIMIT_MIN_WINDOW_MS,
  RateLimiter,
  ServerAlertSection,
  ServerEvents,
  STORAGE_DEFAULT_FILE_EXPIRATION_SECONDS,
  STORAGE_MAX_FILES_PER_MESSAGE,
  STORAGE_MAX_MEDIA_PROXY_CACHE_SECONDS,
  STORAGE_MAX_MEDIA_PROXY_MAX_REDIRECTS,
  STORAGE_MAX_MEDIA_PROXY_MAX_SIZE,
  STORAGE_MAX_MEDIA_PROXY_TIMEOUT_SECONDS,
  STORAGE_MIN_MEDIA_PROXY_MAX_SIZE,
  STORAGE_MIN_MEDIA_PROXY_TIMEOUT_SECONDS,
  type TPublicServerSettings,
  type TRateLimiters,
  type TServerAlerts,
  type TTempFile
} from '@sharkord/shared';
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  getCaller,
  initTest,
  login,
  uploadFile
} from '../../__tests__/helpers';
import { loadMockedPlugins, resetPluginMocks } from '../../__tests__/mocks';
import { TEST_SECRET_TOKEN } from '../../__tests__/seed';
import { tdb } from '../../__tests__/setup';
import { config } from '../../config';
import { sampleMetrics } from '../../crons/sample-metrics';
import { insertMetricsSample } from '../../db/mutations/metrics';
import { getPublicSettings, getSettings } from '../../db/queries/server';
import { activityLog, files, rolePermissions } from '../../db/schema';
import { fileManager } from '../../helpers/file-manager';
import { getRateLimit, getRateLimits } from '../../helpers/rate-limits';
import { pluginManager } from '../../plugins';
import { eventBus } from '../../plugins/event-bus';
import { drainActivityLogQueue } from '../../queues/activity-log';
import { drainLoginsQueue } from '../../queues/logins';
import { VoiceRuntime } from '../../runtimes/voice';
import { SERVER_VERSION } from '../../utils/env';
import { clearMetricsSamples } from '../../utils/metrics-samples';
import { pubsub } from '../../utils/pubsub';

describe('others router', () => {
  test('should throw when user tries to join with no handshake', async () => {
    const { caller } = await getCaller(1);

    await expect(
      caller.others.joinServer({
        handshakeHash: ''
      })
    ).rejects.toThrow('Invalid handshake hash');
  });

  test('should report the server version on handshake', async () => {
    const { caller } = await getCaller(1);
    const { serverVersion } = await caller.others.handshake();

    expect(serverVersion).toBe(SERVER_VERSION);
  });

  test('should allow user to join with valid handshake', async () => {
    const joiningUserId = 1;

    const { caller } = await getCaller(joiningUserId);
    const { handshakeHash } = await caller.others.handshake();

    const result = await caller.others.joinServer({
      handshakeHash
    });

    expect(result).toHaveProperty('categories');
    expect(result).toHaveProperty('channels');
    expect(result).toHaveProperty('users');
    expect(result).toHaveProperty('serverId');
    expect(result).toHaveProperty('serverName');
    expect(result).toHaveProperty('ownUserId');
    expect(result).toHaveProperty('voiceMap');
    expect(result).toHaveProperty('roles');
    expect(result).toHaveProperty('emojis');
    expect(result).toHaveProperty('channelPermissions');
    expect(result).toHaveProperty('commands');
    expect(result).toHaveProperty('pluginIdsWithComponents');

    expect(result.ownUserId).toBe(joiningUserId);

    for (const user of result.users) {
      expect(user._identity).toBeUndefined();
    }
  });

  // the private voice channel is visible to the owner only
  test('should leave the calls of hidden channels out of the voice map', async () => {
    const privateCall = new VoiceRuntime(4);
    const publicCall = new VoiceRuntime(2);

    privateCall.addUser(1, { micMuted: false, soundMuted: false });
    publicCall.addUser(3, { micMuted: false, soundMuted: false });

    try {
      const { caller: owner } = await getCaller(1);
      const { handshakeHash: ownerHash } = await owner.others.handshake();
      const ownerJoin = await owner.others.joinServer({
        handshakeHash: ownerHash
      });

      const { caller: member } = await getCaller(2);
      const { handshakeHash: memberHash } = await member.others.handshake();
      const memberJoin = await member.others.joinServer({
        handshakeHash: memberHash
      });

      expect(Object.keys(ownerJoin.voiceMap).sort()).toEqual(['2', '4']);
      expect(Object.keys(memberJoin.voiceMap)).toEqual(['2']);
      expect(Object.keys(memberJoin.externalStreamsMap)).toEqual(['2']);
    } finally {
      await privateCall.destroy();
      await publicCall.destroy();
    }
  });

  test('should ask for password if server has one set', async () => {
    const { caller } = await initTest(1);
    const { hasPassword } = await caller.others.handshake();

    expect(hasPassword).toBe(false);

    await caller.others.updateSettings({
      password: 'testpassword'
    });

    const { hasPassword: hasPasswordAfter } = await caller.others.handshake();

    expect(hasPasswordAfter).toBe(true);
  });

  test('should only ask for password on first join when setting is enabled', async () => {
    const { caller } = await initTest(1);

    // joining queues the login row rather than awaiting it, and "has this user joined before"
    // reads that row. without the drain this passes only when a full run happens to give the
    // queue enough turns, and fails when the file runs alone
    await drainLoginsQueue();

    await caller.others.updateSettings({
      password: 'testpassword',
      onlyAskForPasswordOnFirstJoin: true
    });

    const { hasPassword: ownerHasPassword } = await caller.others.handshake();

    expect(ownerHasPassword).toBe(false);

    const { caller: secondUserCaller } = await getCaller(2);
    const { hasPassword: secondUserHasPassword } =
      await secondUserCaller.others.handshake();

    expect(secondUserHasPassword).toBe(true);
  });

  test('should reject a wrong server password of either length', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({
      password: 'testpassword',
      onlyAskForPasswordOnFirstJoin: false
    });

    const { caller: secondUserCaller } = await getCaller(2);
    const { handshakeHash } = await secondUserCaller.others.handshake();

    // safeCompare returns early on a length mismatch and runs timingSafeEqual otherwise,
    // so both shapes are worth covering
    await expect(
      secondUserCaller.others.joinServer({ handshakeHash, password: 'short' })
    ).rejects.toThrow('Invalid password');

    await expect(
      secondUserCaller.others.joinServer({
        handshakeHash,
        password: 'testpasswerd'
      })
    ).rejects.toThrow('Invalid password');

    const joined = await secondUserCaller.others.joinServer({
      handshakeHash,
      password: 'testpassword'
    });

    expect(joined.ownUserId).toBe(2);
  });

  test('should require password for first join and skip it afterwards when setting is enabled', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({
      password: 'testpassword',
      onlyAskForPasswordOnFirstJoin: true
    });

    const { caller: secondUserCaller } = await getCaller(2);
    const { handshakeHash } = await secondUserCaller.others.handshake();

    await expect(
      secondUserCaller.others.joinServer({
        handshakeHash
      })
    ).rejects.toThrow('Invalid password');

    await secondUserCaller.others.joinServer({
      handshakeHash,
      password: 'testpassword'
    });

    // the skip-it-afterwards half depends on this join's login row being written
    await drainLoginsQueue();

    const { hasPassword } = await secondUserCaller.others.handshake();

    expect(hasPassword).toBe(false);

    const { handshakeHash: secondHandshakeHash } =
      await secondUserCaller.others.handshake();

    await expect(
      secondUserCaller.others.joinServer({
        handshakeHash: secondHandshakeHash
      })
    ).resolves.toBeDefined();
  });

  test('should update server settings', async () => {
    const { caller } = await initTest(1);

    const newSettings = {
      name: 'Updated Test Server',
      description: 'An updated description',
      allowNewUsers: false,
      directMessagesEnabled: false,
      storageUploadEnabled: false,
      storageFileSharingInDirectMessages: false,
      storageQuota: 10 * 1024 * 1024 * 1024,
      storageMaxAvatarSize: 2 * 1024 * 1024,
      storageMaxBannerSize: 4 * 1024 * 1024,
      storageMaxFilesPerMessage: 6,
      webRtcSimulcastEnabled: true,
      enableLinkPreviews: false,
      storageImageOptimizationEnabled: true,
      storageImageOptimizationQuality: 72,
      storageMediaProxyEnabled: false,
      storageMediaProxyMaxSize: 50 * 1024 * 1024,
      storageMediaProxyTimeoutSeconds: 20,
      storageMediaProxyCacheSeconds: 3600,
      storageMediaProxyMaxRedirects: 5,
      storageSignedUrlsIncludeAssets: true
    };

    await caller.others.updateSettings(newSettings);

    const settings = await caller.others.getSettings();

    expect(settings.name).toBe(newSettings.name);
    expect(settings.description).toBe(newSettings.description);
    expect(settings.allowNewUsers).toBe(newSettings.allowNewUsers);
    expect(settings.enableLinkPreviews).toBe(newSettings.enableLinkPreviews);
    expect(settings.directMessagesEnabled).toBe(
      newSettings.directMessagesEnabled
    );
    expect(settings.storageUploadEnabled).toBe(
      newSettings.storageUploadEnabled
    );
    expect(settings.storageFileSharingInDirectMessages).toBe(
      newSettings.storageFileSharingInDirectMessages
    );
    expect(settings.storageQuota).toBe(newSettings.storageQuota);
    expect(settings.storageMaxAvatarSize).toBe(
      newSettings.storageMaxAvatarSize
    );
    expect(settings.storageMaxBannerSize).toBe(
      newSettings.storageMaxBannerSize
    );
    expect(settings.storageMaxFilesPerMessage).toBe(
      newSettings.storageMaxFilesPerMessage
    );
    expect(settings.webRtcSimulcastEnabled).toBe(
      newSettings.webRtcSimulcastEnabled
    );
    expect(settings.storageImageOptimizationEnabled).toBe(
      newSettings.storageImageOptimizationEnabled
    );
    expect(settings.storageImageOptimizationQuality).toBe(
      newSettings.storageImageOptimizationQuality
    );
    expect(settings.storageMediaProxyEnabled).toBe(
      newSettings.storageMediaProxyEnabled
    );
    expect(settings.storageSignedUrlsIncludeAssets).toBe(
      newSettings.storageSignedUrlsIncludeAssets
    );
    expect(settings.storageMediaProxyMaxSize).toBe(
      newSettings.storageMediaProxyMaxSize
    );
    expect(settings.storageMediaProxyTimeoutSeconds).toBe(
      newSettings.storageMediaProxyTimeoutSeconds
    );
    expect(settings.storageMediaProxyCacheSeconds).toBe(
      newSettings.storageMediaProxyCacheSeconds
    );
    expect(settings.storageMediaProxyMaxRedirects).toBe(
      newSettings.storageMediaProxyMaxRedirects
    );
  });

  test.each([
    ['storageMediaProxyMaxSize', STORAGE_MIN_MEDIA_PROXY_MAX_SIZE - 1],
    ['storageMediaProxyMaxSize', STORAGE_MAX_MEDIA_PROXY_MAX_SIZE + 1],
    [
      'storageMediaProxyTimeoutSeconds',
      STORAGE_MIN_MEDIA_PROXY_TIMEOUT_SECONDS - 1
    ],
    [
      'storageMediaProxyTimeoutSeconds',
      STORAGE_MAX_MEDIA_PROXY_TIMEOUT_SECONDS + 1
    ],
    ['storageMediaProxyCacheSeconds', -1],
    [
      'storageMediaProxyCacheSeconds',
      STORAGE_MAX_MEDIA_PROXY_CACHE_SECONDS + 1
    ],
    ['storageMediaProxyMaxRedirects', -1],
    ['storageMediaProxyMaxRedirects', STORAGE_MAX_MEDIA_PROXY_MAX_REDIRECTS + 1]
  ])('should refuse %s set to %d', async (key, value) => {
    const { caller } = await initTest(1);

    await expect(
      caller.others.updateSettings({ [key]: value })
    ).rejects.toThrow();
  });

  test.each([60, 31_536_000, 3_153_600_000, null])(
    'should store a default file expiration of %p and send it to every client',
    async (storageFileExpirationSeconds) => {
      const { caller } = await initTest(1);
      const published: TPublicServerSettings[] = [];
      const events = pubsub.subscribe(ServerEvents.SERVER_SETTINGS_UPDATE);
      const subscription = events.subscribe({
        next: (settings) => published.push(settings)
      });

      await caller.others.updateSettings({ storageFileExpirationSeconds });
      await Bun.sleep(0);

      subscription.unsubscribe();

      const storageSettings = await caller.others.getStorageSettings();
      const { initialData } = await initTest(2);

      expect(storageSettings.storageSettings.storageFileExpirationSeconds).toBe(
        storageFileExpirationSeconds
      );
      expect(
        published.map((settings) => settings.storageFileExpirationSeconds)
      ).toEqual([storageFileExpirationSeconds]);
      expect(initialData.publicSettings.storageFileExpirationSeconds).toBe(
        storageFileExpirationSeconds
      );
    }
  );

  test.each([
    [59, 'expected number to be >=60'],
    [0, 'expected number to be >=60'],
    [-1, 'expected number to be >=60'],
    [60.5, 'expected int'],
    [3_153_600_001, 'expected number to be <=3153600000']
  ])(
    'should refuse a default file expiration of %d',
    async (storageFileExpirationSeconds, expectedMessage) => {
      const { caller } = await initTest(1);

      await expect(
        caller.others.updateSettings({ storageFileExpirationSeconds })
      ).rejects.toThrow(expectedMessage);

      const settings = await getSettings();

      expect(settings.storageFileExpirationSeconds).toBe(
        STORAGE_DEFAULT_FILE_EXPIRATION_SECONDS
      );
    }
  );

  test('should never expire a logo, an avatar, a banner or an emoji', async () => {
    const { caller, mockedToken } = await initTest(1);

    const upload = async (name: string) => {
      const response = await uploadFile(
        new File([name], name, { type: 'image/png' }),
        mockedToken
      );
      const { id } = (await response.json()) as TTempFile;

      return id;
    };

    await caller.others.changeLogo({ fileId: await upload('logo.png') });
    await caller.users.changeAvatar({ fileId: await upload('avatar.png') });
    await caller.users.changeBanner({ fileId: await upload('banner.png') });
    await caller.emojis.add([
      { fileId: await upload('emoji.png'), name: 'permanent' }
    ]);

    const assets = await tdb
      .select({ originalName: files.originalName, expiresAt: files.expiresAt })
      .from(files)
      .where(eq(files.extension, '.png'))
      .orderBy(files.id);

    expect(assets).toEqual([
      { originalName: 'logo.png', expiresAt: null },
      { originalName: 'avatar.png', expiresAt: null },
      { originalName: 'banner.png', expiresAt: null },
      { originalName: 'emoji.png', expiresAt: null }
    ]);
  });

  test('should refuse a per-message file cap send-message could never honour', async () => {
    const { caller } = await initTest(1);

    // send-message rejects at STORAGE_MAX_FILES_PER_MESSAGE in zod before it reads this
    // setting, so anything above it is a limit the server would never apply
    await expect(
      caller.others.updateSettings({
        storageMaxFilesPerMessage: STORAGE_MAX_FILES_PER_MESSAGE + 1
      })
    ).rejects.toThrow();

    await caller.others.updateSettings({
      storageMaxFilesPerMessage: STORAGE_MAX_FILES_PER_MESSAGE
    });

    const settings = await caller.others.getSettings();

    expect(settings.storageMaxFilesPerMessage).toBe(
      STORAGE_MAX_FILES_PER_MESSAGE
    );
  });

  describe('server wizard', () => {
    test('should show the wizard after claiming ownership', async () => {
      const { caller } = await initTest(2);

      const { showServerWizard } = await caller.others.useSecretToken({
        token: TEST_SECRET_TOKEN
      });

      expect(showServerWizard).toBe(true);
    });

    test('should not show the wizard after claiming ownership once completed', async () => {
      const { caller: owner } = await initTest(1);

      await owner.others.updateSettings({ serverWizardCompleted: true });

      expect((await getSettings()).serverWizardCompleted).toBe(true);

      const { caller } = await initTest(2);
      const { showServerWizard } = await caller.others.useSecretToken({
        token: TEST_SECRET_TOKEN
      });

      expect(showServerWizard).toBe(false);
    });

    test('should not let a user without manage settings complete the wizard', async () => {
      const { caller } = await initTest(2);

      await expect(
        caller.others.updateSettings({ serverWizardCompleted: true })
      ).rejects.toThrow('Insufficient permissions');
    });
  });

  describe('storage settings permissions', () => {
    const grantOnly = async (permissions: Permission[]) => {
      await tdb
        .delete(rolePermissions)
        .where(eq(rolePermissions.roleId, 2))
        .run();

      await tdb.insert(rolePermissions).values(
        permissions.map((permission) => ({
          roleId: 2,
          permission,
          createdAt: Date.now()
        }))
      );
    };

    test('should refuse a storage field without MANAGE_STORAGE', async () => {
      await grantOnly([Permission.MANAGE_SETTINGS]);

      const { caller } = await initTest(2);

      await expect(
        caller.others.updateSettings({ storageQuota: 123 })
      ).rejects.toThrow('Insufficient permissions');
    });

    test('should refuse to read the storage settings without MANAGE_STORAGE', async () => {
      await grantOnly([Permission.MANAGE_SETTINGS]);

      const { caller } = await initTest(2);

      await expect(caller.others.getStorageSettings()).rejects.toThrow(
        'Insufficient permissions'
      );
    });

    test('should not change the default file expiration without MANAGE_STORAGE', async () => {
      await grantOnly([Permission.MANAGE_SETTINGS]);

      const { caller } = await initTest(2);

      await expect(
        caller.others.updateSettings({ storageFileExpirationSeconds: 60 })
      ).rejects.toThrow('Insufficient permissions');

      const settings = await getSettings();

      expect(settings.storageFileExpirationSeconds).toBe(
        STORAGE_DEFAULT_FILE_EXPIRATION_SECONDS
      );
    });

    test('should allow a storage field with MANAGE_STORAGE alone', async () => {
      await grantOnly([Permission.MANAGE_STORAGE]);

      const { caller } = await initTest(2);

      await caller.others.updateSettings({ storageQuota: 123 });

      const settings = await getSettings();

      expect(settings.storageQuota).toBe(123);
    });

    test('should refuse a non-storage field with MANAGE_STORAGE alone', async () => {
      await grantOnly([Permission.MANAGE_STORAGE]);

      const { caller } = await initTest(2);

      await expect(
        caller.others.updateSettings({ name: 'Renamed' })
      ).rejects.toThrow('Insufficient permissions');
    });

    test('should require both when the update mixes the two', async () => {
      await grantOnly([Permission.MANAGE_STORAGE]);

      const { caller } = await initTest(2);

      await expect(
        caller.others.updateSettings({ name: 'Renamed', storageQuota: 123 })
      ).rejects.toThrow('Insufficient permissions');
    });
  });

  test('should announce saved settings to plugins', async () => {
    const { caller } = await initTest(1);
    const { caller: memberCaller } = await initTest(2);
    const seen: TPublicServerSettings[] = [];

    const unregister = eventBus.register(
      'test-plugin',
      'server:settings_updated',
      (payload) => {
        seen.push(payload);
      }
    );

    await expect(
      memberCaller.others.updateSettings({ name: 'Refused' })
    ).rejects.toThrow('Insufficient permissions');
    await caller.others.updateSettings({ name: 'Renamed' });

    await Bun.sleep(0);
    unregister();

    expect(seen).toEqual([await getPublicSettings()]);
    expect(seen[0]!.name).toBe('Renamed');
  });

  test('should let an admin read the join password back and clear it', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({ password: 'testpassword' });

    const settings = await caller.others.getSettings();

    // the form shows what is actually set, which is what makes emptying it meaningful
    expect(settings.password).toBe('testpassword');

    // the ownership credential is a different thing and stays hidden
    expect('secretToken' in settings).toBe(false);

    await caller.others.updateSettings({ password: null });

    const { caller: joiner } = await getCaller(2);
    const { hasPassword } = await joiner.others.handshake();

    expect(hasPassword).toBe(false);
  });

  test('should keep the server password when saving unrelated settings', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({
      password: 'testpassword'
    });

    // the storage settings form sends exactly this shape, with no password
    await caller.others.updateSettings({
      storageUploadEnabled: false
    });

    const { caller: secondUserCaller } = await getCaller(2);
    const { hasPassword } = await secondUserCaller.others.handshake();

    expect(hasPassword).toBe(true);
  });

  test('should not touch plugins when saving unrelated settings', async () => {
    const { caller } = await initTest(1);

    let unloadCalls = 0;
    const originalUnload = pluginManager.unloadPlugins;

    pluginManager.unloadPlugins = async () => {
      unloadCalls++;
    };

    try {
      await caller.others.updateSettings({
        storageUploadEnabled: false
      });
    } finally {
      pluginManager.unloadPlugins = originalUnload;
    }

    expect(unloadCalls).toBe(0);
  });

  test('should not log the server password', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({
      name: 'Logged Server',
      password: 'testpassword'
    });

    await Bun.sleep(20);

    const entries = await tdb
      .select({ details: activityLog.details })
      .from(activityLog)
      .where(eq(activityLog.type, ActivityLogType.EDIT_SERVER_SETTINGS));

    expect(entries.length).toBeGreaterThan(0);
    expect(JSON.stringify(entries)).not.toContain('testpassword');
  });

  test('should not expose server secrets in get settings', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({
      password: 'testpassword'
    });

    const settings = await caller.others.getSettings();

    expect('secretToken' in settings).toBe(false);
  });

  test('should throw when user lacks permissions (update settings)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.others.updateSettings({
        name: 'Attempted Update'
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should return metrics samples', async () => {
    const { caller } = await initTest(1);

    await sampleMetrics();
    await sampleMetrics();

    const { enabled, samples } = await caller.others.getMetrics({
      range: MetricsRange.FIVE_MINUTES
    });
    const latest = samples[samples.length - 1]!;

    clearMetricsSamples();

    expect(enabled).toBe(true);
    expect(samples.length).toBeGreaterThan(0);
    expect(latest.memory).toBeGreaterThan(0);
    expect(latest.systemMemoryTotal).toBeGreaterThan(0);
  });

  test('should report worker memory as peak everywhere but linux', async () => {
    const { caller } = await initTest(1);

    const { workerMemoryIsPeak } = await caller.others.getMetrics({
      range: MetricsRange.FIVE_MINUTES
    });

    expect(workerMemoryIsPeak).toBe(process.platform !== 'linux');
  });

  test('should return stored metrics samples for long ranges', async () => {
    const { caller } = await initTest(1);
    const now = Date.now();
    const stored = {
      timestamp: now - 60_000,
      cpu: 12,
      memory: 1000,
      systemCpu: 40,
      systemMemoryUsed: 500,
      systemMemoryTotal: 2000,
      workerCpu: 3,
      workerMemory: 300,
      voiceRx: 2048,
      voiceTx: 4096,
      onlineUsers: 4,
      voiceUsers: 2,
      voiceProducers: 3,
      voiceConsumers: 6,
      eventLoopLag: 15
    };

    await insertMetricsSample({
      ...stored,
      timestamp: now - 8 * 24 * 60 * 60_000
    });
    await insertMetricsSample(stored);

    const { enabled, samples } = await caller.others.getMetrics({
      range: MetricsRange.SEVEN_DAYS
    });

    expect(enabled).toBe(true);
    expect(samples).toEqual([stored]);
  });

  test('should return no metrics samples when metrics are disabled', async () => {
    const { caller } = await initTest(1);

    await sampleMetrics();
    await sampleMetrics();
    await caller.others.updateSettings({ metricsEnabled: false });

    const result = await caller.others.getMetrics({
      range: MetricsRange.FIVE_MINUTES
    });

    clearMetricsSamples();

    expect(result.enabled).toBe(false);
    expect(result.samples).toEqual([]);
  });

  test('should persist the metrics setting', async () => {
    const { caller } = await initTest(1);

    await caller.others.updateSettings({ metricsEnabled: false });

    const settings = await caller.others.getSettings();

    expect(settings.metricsEnabled).toBe(false);
  });

  test('should throw when user lacks permissions (toggle metrics)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.others.updateSettings({ metricsEnabled: false })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should throw when user lacks permissions (get metrics)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.others.getMetrics({ range: MetricsRange.FIVE_MINUTES })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should throw when the metrics range is invalid', async () => {
    const { caller } = await initTest(1);

    await expect(
      caller.others.getMetrics({ range: '1y' as MetricsRange })
    ).rejects.toThrow();
  });

  test('should throw when using invalid secret token', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.others.useSecretToken({ token: 'invalid-token' })
    ).rejects.toThrow('Invalid secret token');
  });

  test('should accept valid secret token and assign owner role', async () => {
    const { caller } = await initTest(2);

    await caller.others.useSecretToken({ token: TEST_SECRET_TOKEN });

    const allUsers = await caller.users.getAll();
    const updatedUser = allUsers.find((u) => u.id === 2);

    expect(updatedUser).toBeDefined();
    expect(updatedUser?.roleIds).toContain(1);
  });

  test('should reject a second ownership claim instead of crashing', async () => {
    const { caller } = await initTest(2);

    await caller.others.useSecretToken({ token: TEST_SECRET_TOKEN });

    await expect(
      caller.others.useSecretToken({ token: TEST_SECRET_TOKEN })
    ).rejects.toThrow('You already have the owner role');
  });

  test('should log an ownership claim', async () => {
    const { caller } = await initTest(2);

    await caller.others.useSecretToken({ token: TEST_SECRET_TOKEN });

    await Bun.sleep(20);

    const entries = await tdb
      .select({ userId: activityLog.userId })
      .from(activityLog)
      .where(eq(activityLog.type, ActivityLogType.USER_CLAIMED_OWNERSHIP));

    expect(entries.length).toBe(1);
    expect(entries[0]!.userId).toBe(2);
  });

  test('should rate limit repeated secret token attempts', async () => {
    const { caller } = await initTest(2);
    const { maxRequests } = getRateLimit(RateLimiter.USE_SECRET_TOKEN);

    for (let i = 0; i < maxRequests; i++) {
      await expect(
        caller.others.useSecretToken({ token: 'invalid-token' })
      ).rejects.toThrow('Invalid secret token');
    }

    await expect(
      caller.others.useSecretToken({ token: 'invalid-token' })
    ).rejects.toThrow('Too many requests. Please try again shortly.');
  });

  test('should change logo', async () => {
    const { caller } = await initTest(1);

    const response = await login('testowner', 'password123');
    const { token } = (await response.json()) as { token: string };

    const logoFile = new File(['logo content'], 'logo.png', {
      type: 'image/png'
    });

    const uploadResponse = await uploadFile(logoFile, token);
    const tempFile = (await uploadResponse.json()) as TTempFile;

    expect(tempFile).toBeDefined();
    expect(tempFile.id).toBeDefined();

    const settingsBefore = await caller.others.getSettings();

    expect(settingsBefore.logo).toBeNull();

    await caller.others.changeLogo({ fileId: tempFile.id });

    const settingsAfter = await caller.others.getSettings();

    expect(settingsAfter.logo).toBeDefined();
    expect(settingsAfter.logo?.originalName).toBe(logoFile.name);

    await caller.others.changeLogo({});

    const settingsAfterRemoval = await caller.others.getSettings();

    expect(settingsAfterRemoval.logo).toBeNull();
  });

  test('should not let a user without MANAGE_SETTINGS change the logo', async () => {
    const { caller: admin, mockedToken: adminToken } = await initTest(1);

    const logoFile = new File(['owner logo'], 'owner-logo.png', {
      type: 'image/png'
    });
    const uploadResponse = await uploadFile(logoFile, adminToken);
    const tempFile = (await uploadResponse.json()) as TTempFile;

    await admin.others.changeLogo({ fileId: tempFile.id });

    const { caller: user } = await initTest(2);

    await expect(user.others.changeLogo({})).rejects.toThrow(
      'Insufficient permissions'
    );

    await expect(
      user.others.changeLogo({ fileId: 'does-not-exist' })
    ).rejects.toThrow('Insufficient permissions');

    const settings = await admin.others.getSettings();

    expect(settings.logo?.originalName).toBe('owner-logo.png');
  });

  test('should keep the existing logo when a replacement cannot be saved', async () => {
    const { caller, mockedToken: token } = await initTest();

    const logoFile = new File(['a logo'], 'keep-me.png', { type: 'image/png' });
    const uploadResponse = await uploadFile(logoFile, token);
    const tempFile = (await uploadResponse.json()) as TTempFile;

    await caller.others.changeLogo({ fileId: tempFile.id });

    const before = await caller.others.getSettings();

    expect(before.logo?.originalName).toBe('keep-me.png');

    // the route used to delete first and save second, so a rejected save left the server
    // with no logo at all
    await expect(
      caller.others.changeLogo({ fileId: 'does-not-exist' })
    ).rejects.toThrow();

    const after = await caller.others.getSettings();

    expect(after.logo?.originalName).toBe('keep-me.png');
  });

  test('should tell the user an expired logo upload has to be picked again', async () => {
    const { caller, mockedToken: token } = await initTest();

    const logoFile = new File(['a logo'], 'late.png', { type: 'image/png' });
    const uploadResponse = await uploadFile(logoFile, token);
    const tempFile = (await uploadResponse.json()) as TTempFile;

    await fileManager.removeTemporaryFile(tempFile.id);

    await expect(
      caller.others.changeLogo({ fileId: tempFile.id })
    ).rejects.toThrow(
      'The image upload expired. Please select the image again.'
    );

    const settings = await caller.others.getSettings();

    expect(settings.logo).toBeNull();
  });

  test('should rate limit excessive join attempts', async () => {
    const { caller } = await getCaller(1);

    for (let i = 0; i < 5; i++) {
      await expect(
        caller.others.joinServer({
          handshakeHash: ''
        })
      ).rejects.toThrow('Invalid handshake hash');
    }

    await expect(
      caller.others.joinServer({
        handshakeHash: ''
      })
    ).rejects.toThrow('Too many requests. Please try again shortly.');
  });

  describe('rate limits', () => {
    const withOverride = (
      rateLimiter: RateLimiter,
      maxRequests: number
    ): TRateLimiters => ({
      ...DEFAULT_RATE_LIMITERS,
      overrides: {
        ...DEFAULT_RATE_LIMITERS.overrides,
        [rateLimiter]: { maxRequests, windowMs: 60_000 }
      }
    });

    test('should return the defaults when nothing was saved', async () => {
      const { caller } = await initTest(1);

      expect(await caller.others.getRateLimits()).toEqual({
        rateLimits: DEFAULT_RATE_LIMITERS,
        enabledInConfig: true
      });
    });

    test('should report when config.ini has the limits turned off', async () => {
      const { caller } = await initTest(1);

      config.server.rateLimitersEnabled = false;

      try {
        const { enabledInConfig } = await caller.others.getRateLimits();

        expect(enabledInConfig).toBe(false);
      } finally {
        config.server.rateLimitersEnabled = true;
      }
    });

    test('should stop limiting once the limits are turned off', async () => {
      const { caller } = await initTest(1);

      await caller.others.updateRateLimits({
        ...withOverride(RateLimiter.SIGNAL_TYPING, 1),
        enabled: false
      });

      await caller.messages.signalTyping({ channelId: 1 });

      await expect(
        caller.messages.signalTyping({ channelId: 1 })
      ).resolves.toBeUndefined();
    });

    test('should persist the new limits and serve them back', async () => {
      const { caller } = await initTest(1);
      const rateLimits = withOverride(RateLimiter.SEARCH, 3);

      await caller.others.updateRateLimits(rateLimits);

      const settings = await getSettings();

      expect(settings.rateLimiters).toEqual(rateLimits);
      const { rateLimits: served } = await caller.others.getRateLimits();

      expect(served).toEqual(rateLimits);
      expect(getRateLimits()).toEqual(rateLimits);
    });

    test('should apply a new override to the next request', async () => {
      const { caller } = await initTest(1);

      await caller.others.updateRateLimits(
        withOverride(RateLimiter.SIGNAL_TYPING, 1)
      );

      await caller.messages.signalTyping({ channelId: 1 });

      await expect(
        caller.messages.signalTyping({ channelId: 1 })
      ).rejects.toThrow('Too many requests. Please try again shortly.');
    });

    test('should apply the global limit to a route without an override', async () => {
      const { caller } = await initTest(1);

      await caller.others.updateRateLimits({
        ...DEFAULT_RATE_LIMITERS,
        global: {
          maxRequests: RATE_LIMIT_MIN_GLOBAL_REQUESTS,
          windowMs: 60_000
        }
      });

      // the update itself was the first request on its own route, the rest use another
      for (let i = 0; i < RATE_LIMIT_MIN_GLOBAL_REQUESTS; i++) {
        await caller.others.getRateLimits();
      }

      await expect(caller.others.getRateLimits()).rejects.toThrow(
        'Too many requests. Please try again shortly.'
      );

      // each route counts on its own, so exhausting one leaves the others usable
      await expect(caller.others.getSettings()).resolves.toBeDefined();
    });

    test('should let an override allow more than the global limit', async () => {
      const { caller } = await initTest(1);

      await caller.others.updateRateLimits({
        ...withOverride(RateLimiter.SIGNAL_TYPING, 50),
        global: {
          maxRequests: RATE_LIMIT_MIN_GLOBAL_REQUESTS,
          windowMs: 60_000
        }
      });

      for (let i = 0; i < 50; i++) {
        await caller.messages.signalTyping({ channelId: 1 });
      }

      await expect(
        caller.messages.signalTyping({ channelId: 1 })
      ).rejects.toThrow('Too many requests. Please try again shortly.');
    });

    test('should log the change in the activity log', async () => {
      const { caller } = await initTest(1);
      const rateLimits = withOverride(RateLimiter.SEARCH, 3);

      await caller.others.updateRateLimits(rateLimits);
      await drainActivityLogQueue();

      const entry = await tdb
        .select({ userId: activityLog.userId, details: activityLog.details })
        .from(activityLog)
        .where(eq(activityLog.type, ActivityLogType.EDIT_SERVER_SETTINGS))
        .get();

      expect(entry).toEqual({
        userId: 1,
        details: { values: { rateLimiters: rateLimits } }
      });
    });

    test('should allow MANAGE_RATE_LIMITS without MANAGE_SETTINGS', async () => {
      const { caller: owner } = await initTest(1);

      await owner.roles.update({
        roleId: 2,
        name: 'Member',
        color: '#ffffff',
        permissions: [Permission.MANAGE_RATE_LIMITS],
        storageQuotaOverrideEnabled: false,
        storageSpaceQuota: 0
      });

      const { caller } = await initTest(2);
      const rateLimits = withOverride(RateLimiter.SEARCH, 3);

      await caller.others.updateRateLimits(rateLimits);

      const { rateLimits: served } = await caller.others.getRateLimits();

      expect(served).toEqual(rateLimits);
      await expect(caller.others.getSettings()).rejects.toThrow(
        'Insufficient permissions'
      );
    });

    test('should refuse to read the limits without MANAGE_RATE_LIMITS', async () => {
      const { caller } = await initTest(2);

      await expect(caller.others.getRateLimits()).rejects.toThrow(
        'Insufficient permissions'
      );
    });

    test('should refuse to update the limits without MANAGE_RATE_LIMITS', async () => {
      const { caller } = await initTest(2);

      await expect(
        caller.others.updateRateLimits(DEFAULT_RATE_LIMITERS)
      ).rejects.toThrow('Insufficient permissions');

      const settings = await getSettings();

      expect(settings.rateLimiters).toBeNull();
    });

    test('should refuse a global limit below the minimum', async () => {
      const { caller } = await initTest(1);

      await expect(
        caller.others.updateRateLimits({
          ...DEFAULT_RATE_LIMITERS,
          global: {
            maxRequests: RATE_LIMIT_MIN_GLOBAL_REQUESTS - 1,
            windowMs: 60_000
          }
        })
      ).rejects.toThrow();
    });

    test('should refuse a window below the minimum', async () => {
      const { caller } = await initTest(1);

      await expect(
        caller.others.updateRateLimits({
          ...DEFAULT_RATE_LIMITERS,
          overrides: {
            ...DEFAULT_RATE_LIMITERS.overrides,
            [RateLimiter.SEARCH]: {
              maxRequests: 10,
              windowMs: RATE_LIMIT_MIN_WINDOW_MS - 1
            }
          }
        })
      ).rejects.toThrow();
    });

    test('should refuse an override with no requests allowed', async () => {
      const { caller } = await initTest(1);

      await expect(
        caller.others.updateRateLimits(withOverride(RateLimiter.SEARCH, 0))
      ).rejects.toThrow();
    });

    test('should refuse limits with an override missing', async () => {
      const { caller } = await initTest(1);
      const { search: _search, ...overrides } = DEFAULT_RATE_LIMITERS.overrides;

      await expect(
        caller.others.updateRateLimits({
          ...DEFAULT_RATE_LIMITERS,
          // @ts-expect-error the route has to reject a partial set sent by an older client
          overrides
        })
      ).rejects.toThrow();
    });
  });

  describe('alerts', () => {
    beforeAll(loadMockedPlugins);
    beforeEach(resetPluginMocks);

    // alerts are computed after an async permission check, so tests wait on the emission
    // they expect instead of on a timer
    const watchAlerts = async (userId: number) => {
      const { caller } = await initTest(userId);
      const received: TServerAlerts[] = [];
      let waiter: { count: number; resolve: () => void } | undefined;

      const subscription = (
        await caller.others.onServerAlertsChange()
      ).subscribe({
        next: (alerts) => {
          received.push(alerts);

          if (waiter && received.length >= waiter.count) {
            waiter.resolve();
          }
        }
      });

      const waitFor = async (count: number) => {
        if (received.length < count) {
          const { promise, resolve } = Promise.withResolvers<void>();

          waiter = { count, resolve };

          await promise;
        }

        return received[count - 1];
      };

      return { received, subscription, waitFor };
    };

    test('should send the current alerts when subscribing', async () => {
      await pluginManager.load('plugin-incompatible-sdk-version');

      const { subscription, waitFor } = await watchAlerts(1);

      expect(await waitFor(1)).toEqual({ [ServerAlertSection.PLUGINS]: 1 });

      subscription.unsubscribe();
    });

    test('should send new alerts when a plugin fails to load', async () => {
      const { subscription, waitFor } = await watchAlerts(1);

      expect(await waitFor(1)).toEqual({});

      await pluginManager.load('plugin-incompatible-sdk-version');

      expect(await waitFor(2)).toEqual({ [ServerAlertSection.PLUGINS]: 1 });

      subscription.unsubscribe();
    });

    test('should hide plugin alerts from users who cannot manage plugins', async () => {
      await pluginManager.load('plugin-incompatible-sdk-version');

      const { subscription, waitFor } = await watchAlerts(2);

      expect(await waitFor(1)).toEqual({});

      subscription.unsubscribe();
    });

    test('should send the alerts a user gains with a new role', async () => {
      const { caller } = await initTest(1);

      await pluginManager.load('plugin-incompatible-sdk-version');

      const { subscription, waitFor } = await watchAlerts(2);

      expect(await waitFor(1)).toEqual({});

      await caller.users.addRole({ userId: 2, roleId: OWNER_ROLE_ID });

      expect(await waitFor(2)).toEqual({ [ServerAlertSection.PLUGINS]: 1 });

      subscription.unsubscribe();
    });

    test('should publish a change only when the alerts change', async () => {
      let changes = 0;

      const subscription = pubsub
        .subscribe(ServerEvents.SERVER_ALERTS_CHANGE)
        .subscribe({
          next: () => {
            changes++;
          }
        });

      await pluginManager.load('plugin-incompatible-sdk-version');
      await pluginManager.load('plugin-incompatible-sdk-version');

      expect(changes).toBe(1);

      await pluginManager.togglePlugin(
        'plugin-incompatible-sdk-version',
        false
      );

      subscription.unsubscribe();

      expect(changes).toBe(2);
    });

    test('should clear the alert when the failed plugin is disabled', async () => {
      await pluginManager.load('plugin-incompatible-sdk-version');
      await pluginManager.togglePlugin(
        'plugin-incompatible-sdk-version',
        false
      );

      const { subscription, waitFor } = await watchAlerts(1);

      expect(await waitFor(1)).toEqual({});

      subscription.unsubscribe();
    });

    test('should clear the alert when plugins are unloaded', async () => {
      await pluginManager.load('plugin-incompatible-sdk-version');
      await pluginManager.unloadPlugins();

      const { subscription, waitFor } = await watchAlerts(1);

      expect(await waitFor(1)).toEqual({});

      subscription.unsubscribe();
    });
  });
});
