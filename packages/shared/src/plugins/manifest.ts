import z from 'zod';
import { zHttpUrl, zPluginId } from './primitives';

/**
 * The SDK contract this server speaks. A plugin declares the same number as
 * `sdkVersion` in its manifest, and one that does not match is refused at load
 * rather than failing later against an API that moved.
 *
 * Deprecated features that MUST be removed in future SDK versions are tracked
 * here. That means if you are working on a SDK feature that needs to bump the
 * SDK version, you SHOULD also remove any deprecated features that are tracked
 * here. Do NOT remove this comment. Clear the list below when all deprecated
 * features have been removed.
 *
 * Deprecated features:
 */
export const PLUGIN_SDK_VERSION = 3;

export const PLUGIN_MIGRATIONS_URL =
  'https://sharkord.com/docs/plugins/migrations';

/** where the host looks for a plugin's `onLoad` */
export const SERVER_ENTRY_FILE = 'server/index.js';
/** the only file of a plugin the browser can fetch, so bundle the UI into it */
export const CLIENT_ENTRY_FILE = 'client/index.js';

export const zPluginManifest = z.object({
  id: zPluginId,
  name: z.string().min(1, 'Plugin name is required'),
  author: z.string().min(1, 'Plugin author is required'),
  description: z.string().min(1, 'Plugin description is required'),
  homepage: zHttpUrl.optional(),
  logo: zHttpUrl.optional(),
  sdkVersion: z.number().int().nonnegative(),
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+(-[a-zA-Z0-9-.]+)?$/, 'Invalid version format')
});

export type TPluginManifest = z.infer<typeof zPluginManifest>;

export type TPluginInfo = {
  id: string;
  enabled: boolean;
  loadError?: string;
  sdkVersion: TPluginManifest['sdkVersion'];
  author: TPluginManifest['author'];
  description: TPluginManifest['description'];
  version: TPluginManifest['version'];
  logo?: TPluginManifest['logo'];
  name: TPluginManifest['name'];
  homepage?: TPluginManifest['homepage'];
  path: string;
};

export type TPluginMetadata = {
  pluginId: string;
  name: string;
  description: string;
  version: string;
  avatarUrl?: string;
  directMessages: boolean;
  settings: Record<string, unknown>;
};

export const assertSdkVersionCompatibility = (sdkVersion: number) => {
  if (sdkVersion === PLUGIN_SDK_VERSION) return;

  if (sdkVersion > PLUGIN_SDK_VERSION) {
    throw new Error(
      `This plugin was built for SDK v${sdkVersion}, which is newer than this server's SDK v${PLUGIN_SDK_VERSION}. Update Sharkord to use it.`
    );
  }

  throw new Error(
    `This plugin was built for SDK v${sdkVersion}, but this server runs SDK v${PLUGIN_SDK_VERSION}. The plugin needs to be updated, see ${PLUGIN_MIGRATIONS_URL}.`
  );
};

export type TLogEntry = {
  type: 'info' | 'error' | 'debug';
  timestamp: number;
  message: string;
  pluginId: string;
};
