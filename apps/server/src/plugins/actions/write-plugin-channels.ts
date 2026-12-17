import type {
  ChannelPermission,
  TCategory,
  TChannel,
  TChannelPermissionOverrides
} from '@sharkord/shared';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db';
import { getChannelPermissionOverrides } from '../../db/queries/channels';
import { isDirectMessageChannel } from '../../db/queries/dms';
import { categories, channels } from '../../db/schema';
import {
  createCategory,
  deleteCategory,
  updateCategory
} from '../../helpers/categories';
import {
  clearChannelPermissions,
  setChannelPermissions,
  type TChannelPermissionTarget
} from '../../helpers/channel-permissions';
import {
  createChannel,
  deleteChannel,
  reorderChannels,
  updateChannel,
  type TCreateChannel,
  type TUpdateChannel
} from '../../helpers/channels';
import { invariant } from '../../utils/invariant';

const PLUGIN_ACTOR = null;

const createPluginChannel = (input: TCreateChannel): Promise<TChannel> =>
  createChannel(input, PLUGIN_ACTOR);

const updatePluginChannel = (channelId: number, values: TUpdateChannel) =>
  updateChannel(channelId, values, PLUGIN_ACTOR);

const deletePluginChannel = (channelId: number) =>
  deleteChannel(channelId, PLUGIN_ACTOR);

const reorderPluginChannels = (categoryId: number, channelIds: number[]) =>
  reorderChannels(categoryId, channelIds, PLUGIN_ACTOR);

const setPluginChannelPermissions = (
  channelId: number,
  target: TChannelPermissionTarget,
  permissions: ChannelPermission[]
) => setChannelPermissions(channelId, target, permissions, PLUGIN_ACTOR);

type TOverrideRow = { permission: string; allow: boolean };

const groupAllowed = <TRow extends TOverrideRow>(
  rows: TRow[],
  getTargetId: (row: TRow) => number
) => {
  const grouped = new Map<number, ChannelPermission[]>();

  for (const row of rows) {
    const allowed = grouped.get(getTargetId(row)) ?? [];

    if (row.allow) {
      allowed.push(row.permission as ChannelPermission);
    }

    grouped.set(getTargetId(row), allowed);
  }

  return grouped;
};

const getPluginChannelPermissions = async (
  channelId: number
): Promise<TChannelPermissionOverrides> => {
  const [isDmChannel, channel] = await Promise.all([
    isDirectMessageChannel(channelId),
    db
      .select({ id: channels.id })
      .from(channels)
      .where(eq(channels.id, channelId))
      .limit(1)
      .get()
  ]);

  invariant(!isDmChannel, {
    code: 'FORBIDDEN',
    message: 'Cannot view DM channel permissions'
  });

  invariant(channel, {
    code: 'NOT_FOUND',
    message: 'Channel not found'
  });

  const { rolePermissions, userPermissions } =
    await getChannelPermissionOverrides(channelId);

  const roles = groupAllowed(rolePermissions, ({ roleId }) => roleId);
  const users = groupAllowed(userPermissions, ({ userId }) => userId);

  return {
    roles: [...roles].map(([roleId, permissions]) => ({ roleId, permissions })),
    users: [...users].map(([userId, permissions]) => ({ userId, permissions }))
  };
};

const clearPluginChannelPermissions = (
  channelId: number,
  target: TChannelPermissionTarget
) => clearChannelPermissions(channelId, target, PLUGIN_ACTOR);

const createPluginCategory = (name: string): Promise<TCategory> =>
  createCategory(name, PLUGIN_ACTOR);

const updatePluginCategory = (categoryId: number, name: string) =>
  updateCategory(categoryId, name, PLUGIN_ACTOR);

const deletePluginCategory = (categoryId: number) =>
  deleteCategory(categoryId, PLUGIN_ACTOR);

const listPluginCategories = async (): Promise<TCategory[]> =>
  (await db.select().from(categories)) as TCategory[];

// DMs are left out of the list and of get: they are private conversations,
// and their names would tell who talks to whom
const listPluginChannels = async (): Promise<TChannel[]> =>
  (await db
    .select()
    .from(channels)
    .where(eq(channels.isDm, false))) as TChannel[];

const getPluginChannel = async (
  channelId: number
): Promise<TChannel | undefined> =>
  (await db
    .select()
    .from(channels)
    .where(and(eq(channels.id, channelId), eq(channels.isDm, false)))
    .get()) as TChannel | undefined;

const getPluginCategory = async (
  categoryId: number
): Promise<TCategory | undefined> =>
  (await db
    .select()
    .from(categories)
    .where(eq(categories.id, categoryId))
    .get()) as TCategory | undefined;

export {
  clearPluginChannelPermissions,
  createPluginCategory,
  createPluginChannel,
  deletePluginCategory,
  deletePluginChannel,
  getPluginCategory,
  getPluginChannel,
  getPluginChannelPermissions,
  listPluginCategories,
  listPluginChannels,
  reorderPluginChannels,
  setPluginChannelPermissions,
  updatePluginCategory,
  updatePluginChannel
};
