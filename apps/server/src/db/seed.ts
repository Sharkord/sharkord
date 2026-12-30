import {
  ChannelType,
  DEFAULT_ROLE_PERMISSIONS,
  OWNER_ROLE_ID,
  Permission,
  sha256,
  STORAGE_DEFAULT_FILE_EXPIRATION_SECONDS,
  STORAGE_DEFAULT_IMAGE_OPTIMIZATION_QUALITY,
  STORAGE_DEFAULT_MAX_AVATAR_SIZE,
  STORAGE_DEFAULT_MAX_BANNER_SIZE,
  STORAGE_DEFAULT_MAX_FILES_PER_MESSAGE,
  STORAGE_DEFAULT_MEDIA_PROXY_CACHE_SECONDS,
  STORAGE_DEFAULT_MEDIA_PROXY_MAX_REDIRECTS,
  STORAGE_DEFAULT_MEDIA_PROXY_MAX_SIZE,
  STORAGE_DEFAULT_MEDIA_PROXY_TIMEOUT_SECONDS,
  STORAGE_DEFAULT_SIGNED_URLS_TTL_SECONDS,
  STORAGE_MAX_FILE_SIZE,
  STORAGE_MIN_QUOTA_PER_USER,
  STORAGE_OVERFLOW_ACTION,
  STORAGE_QUOTA,
  type TICategory,
  type TIChannel,
  type TIMessage,
  type TIRole,
  type TISettings,
  type TIUser
} from '@sharkord/shared';
import { randomUUIDv7 } from 'bun';
import chalk from 'chalk';
import { logger } from '../logger';
import { IS_DEVELOPMENT } from '../utils/env';
import { db } from './index';
import {
  categories,
  channels,
  messages,
  rolePermissions,
  roles,
  settings,
  userRoles,
  users
} from './schema';

const seedDatabase = async () => {
  const needsSeeding = (await db.select().from(settings)).length === 0;

  if (!needsSeeding) return;

  logger.debug('Seeding initial database values...');

  const firstStart = Date.now();
  const originalToken = IS_DEVELOPMENT ? 'dev' : randomUUIDv7();

  const initialSettings: TISettings = {
    name: 'Sharkord Server',
    description:
      'This is the default Sharkord server description. Change me in the server settings!',
    password: '',
    onlyAskForPasswordOnFirstJoin: false,
    serverId: Bun.randomUUIDv7(),
    secretToken: await sha256(originalToken),
    allowNewUsers: true,
    allowRecoveryCodes: true,
    directMessagesEnabled: true,
    storageUploadEnabled: true,
    storageQuota: STORAGE_QUOTA,
    storageUploadMaxFileSize: STORAGE_MAX_FILE_SIZE,
    storageMaxAvatarSize: STORAGE_DEFAULT_MAX_AVATAR_SIZE,
    storageMaxBannerSize: STORAGE_DEFAULT_MAX_BANNER_SIZE,
    storageMaxFilesPerMessage: STORAGE_DEFAULT_MAX_FILES_PER_MESSAGE,
    storageFileSharingInDirectMessages: true,
    storageSpaceQuotaByUser: STORAGE_MIN_QUOTA_PER_USER,
    storageOverflowAction: STORAGE_OVERFLOW_ACTION,
    storageFileExpirationSeconds: STORAGE_DEFAULT_FILE_EXPIRATION_SECONDS,
    enablePlugins: false,
    enableSearch: true,
    enableLinkPreviews: true,
    metricsEnabled: true,
    webRtcSimulcastEnabled: false,
    showWelcomeDialog: true,
    storageSignedUrlsEnabled: false,
    storageSignedUrlsTtlSeconds: STORAGE_DEFAULT_SIGNED_URLS_TTL_SECONDS,
    storageImageOptimizationEnabled: false,
    storageImageOptimizationQuality: STORAGE_DEFAULT_IMAGE_OPTIMIZATION_QUALITY,
    storageMediaProxyEnabled: true,
    storageMediaProxyMaxSize: STORAGE_DEFAULT_MEDIA_PROXY_MAX_SIZE,
    storageMediaProxyTimeoutSeconds:
      STORAGE_DEFAULT_MEDIA_PROXY_TIMEOUT_SECONDS,
    storageMediaProxyCacheSeconds: STORAGE_DEFAULT_MEDIA_PROXY_CACHE_SECONDS,
    storageMediaProxyMaxRedirects: STORAGE_DEFAULT_MEDIA_PROXY_MAX_REDIRECTS
  };

  await db.insert(settings).values(initialSettings);

  const initialCategories: TICategory[] = [
    {
      name: 'Text Channels',
      position: 1,
      createdAt: firstStart
    },
    {
      name: 'Voice Channels',
      position: 2,
      createdAt: firstStart
    }
  ];

  const initialChannels: TIChannel[] = [
    {
      type: ChannelType.TEXT,
      name: 'General Text',
      position: 0,
      categoryId: 1,
      topic: 'General text channel',
      createdAt: firstStart
    },
    {
      type: ChannelType.TEXT,
      name: 'General Text 2',
      position: 1,
      categoryId: 1,
      topic: 'General text channel 2',
      createdAt: firstStart
    },
    {
      type: ChannelType.VOICE,
      name: 'General Voice',
      position: 0,
      categoryId: 2,
      topic: 'General voice channel',
      createdAt: firstStart
    },
    {
      type: ChannelType.VOICE,
      name: 'General Voice 2',
      position: 1,
      categoryId: 2,
      topic: 'General voice channel 2',
      createdAt: firstStart
    }
  ];

  const initialRoles: TIRole[] = [
    {
      name: 'Owner',
      color: '#FFFFFF',
      isDefault: false,
      isPersistent: true,
      storageQuotaOverrideEnabled: false,
      storageSpaceQuota: 0,
      createdAt: firstStart
    },
    {
      name: 'Member',
      color: '#FFFFFF',
      isPersistent: true,
      isDefault: true,
      storageQuotaOverrideEnabled: false,
      storageSpaceQuota: 0,
      createdAt: firstStart
    }
  ];

  const initialUsers: TIUser[] = [
    {
      identity: await sha256(randomUUIDv7()),
      name: 'Sharkord',
      avatarId: null,
      password: 'sharkord',
      bannerId: null,
      bio: 'Hey, I am Sharkord!',
      createdAt: firstStart
    }
  ];

  const initialMessages: TIMessage[] = [
    {
      channelId: 1,
      content: '<p>Welcome to sharkord!</p>',
      metadata: null,
      userId: 1,
      createdAt: firstStart
    }
  ];

  const initialRolePermissions: {
    [roleId: number]: Permission[];
  } = {
    1: Object.values(Permission), // Owner (all permissions)
    2: DEFAULT_ROLE_PERMISSIONS // Member (default permissions)
  };

  await db.insert(categories).values(initialCategories);
  await db.insert(channels).values(initialChannels);
  await db.insert(roles).values(initialRoles);
  await db.insert(users).values(initialUsers);
  await db.insert(messages).values(initialMessages);

  for (const [roleId, permissions] of Object.entries(initialRolePermissions)) {
    for (const permission of permissions) {
      await db.insert(rolePermissions).values({
        roleId: Number(roleId),
        permission,
        createdAt: Date.now()
      });
    }
  }

  await db.insert(userRoles).values({
    userId: 1,
    roleId: OWNER_ROLE_ID,
    createdAt: firstStart
  });

  const notice = [
    chalk.redBright.bold('🚨🚨 I M P O R T A N T 🚨🚨'),
    chalk.dim('────────────────────────────────────────────────────'),
    chalk.whiteBright('This server has been started for the first time.'),
    chalk.whiteBright(
      'Please save this access token somewhere safe, as it will not be shown again and there is no way to recover it.'
    ),
    chalk.whiteBright(
      'The access token below is used to gain admin privileges. Anyone with this token can take over the server.'
    ),
    chalk.white('Please read the documentation on how to use this token.'),
    chalk.yellowBright('────────────────────────────────────────────────────'),
    chalk.bold.greenBright(originalToken),
    chalk.yellowBright('────────────────────────────────────────────────────')
  ].join('\n');

  console.log('\n%s\n', notice);
};

export { seedDatabase };
