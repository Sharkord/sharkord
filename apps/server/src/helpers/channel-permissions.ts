import { ActivityLogType, ChannelPermission } from '@sharkord/shared';
import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { publishChannelAccessChange } from '../db/publishers';
import { getAffectedOnlineUserIdsForChannel } from '../db/queries/channels';
import { isDirectMessageChannel } from '../db/queries/dms';
import {
  channelRolePermissions,
  channels,
  channelUserPermissions,
  roles,
  users
} from '../db/schema';
import { eventBus } from '../plugins/event-bus';
import { enqueueActivityLog } from '../queues/activity-log';
import { invariant } from '../utils/invariant';
import { stopRevokedVoiceStreams } from './voice-stream-permissions';

type TChannelPermissionTarget = { userId: number } | { roleId: number };

type TTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const allPermissions = Object.values(ChannelPermission);

const assertChannelPermissionTarget = async (
  channelId: number,
  target: TChannelPermissionTarget,
  action: 'update' | 'delete'
) => {
  const isDmChannel = await isDirectMessageChannel(channelId);

  invariant(!isDmChannel, {
    code: 'FORBIDDEN',
    message: `Cannot ${action} DM channel permissions`
  });

  const [channel, targetRow] = await Promise.all([
    db
      .select({ id: channels.id })
      .from(channels)
      .where(eq(channels.id, channelId))
      .limit(1)
      .get(),

    'userId' in target
      ? db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, target.userId))
          .limit(1)
          .get()
      : db
          .select({ id: roles.id })
          .from(roles)
          .where(eq(roles.id, target.roleId))
          .limit(1)
          .get()
  ]);

  invariant(channel, {
    code: 'NOT_FOUND',
    message: 'Channel not found'
  });

  invariant(targetRow, {
    code: 'NOT_FOUND',
    message: 'userId' in target ? 'User not found' : 'Role not found'
  });
};

const deleteTargetPermissions = (
  tx: TTransaction,
  channelId: number,
  target: TChannelPermissionTarget
) => {
  if ('userId' in target) {
    tx.delete(channelUserPermissions)
      .where(
        and(
          eq(channelUserPermissions.channelId, channelId),
          eq(channelUserPermissions.userId, target.userId)
        )
      )
      .run();

    return;
  }

  tx.delete(channelRolePermissions)
    .where(
      and(
        eq(channelRolePermissions.channelId, channelId),
        eq(channelRolePermissions.roleId, target.roleId)
      )
    )
    .run();
};

// whoever lost the channel has to be told and dropped from its voice streams,
// whoever gained it has to receive it
const applyAccessChange = async (
  channelId: number,
  write: () => void
): Promise<void> => {
  const audienceBefore = await getAffectedOnlineUserIdsForChannel(
    channelId,
    ChannelPermission.VIEW_CHANNEL
  );

  write();

  await publishChannelAccessChange(channelId, audienceBefore);
  await stopRevokedVoiceStreams();
};

// every permission gets a row, so the ones left out are denied rather than
// inherited, the same as saving the channel permission settings
const setChannelPermissions = async (
  channelId: number,
  target: TChannelPermissionTarget,
  permissions: ChannelPermission[],
  actorId: number | null
): Promise<void> => {
  await assertChannelPermissionTarget(channelId, target, 'update');

  const createdAt = Date.now();
  const rows = allPermissions.map((permission) => ({
    channelId,
    permission,
    allow: permissions.includes(permission),
    createdAt
  }));

  await applyAccessChange(channelId, () => {
    db.transaction((tx) => {
      deleteTargetPermissions(tx, channelId, target);

      if ('userId' in target) {
        tx.insert(channelUserPermissions)
          .values(rows.map((row) => ({ ...row, userId: target.userId })))
          .run();
      } else {
        tx.insert(channelRolePermissions)
          .values(rows.map((row) => ({ ...row, roleId: target.roleId })))
          .run();
      }
    });
  });

  eventBus.emit('channel:permissions_updated', {
    channelId,
    target,
    permissions: allPermissions.filter((permission) =>
      permissions.includes(permission)
    )
  });

  enqueueActivityLog({
    type: ActivityLogType.UPDATED_CHANNEL_PERMISSIONS,
    userId: actorId,
    details: {
      channelId,
      targetUserId: 'userId' in target ? target.userId : undefined,
      targetRoleId: 'roleId' in target ? target.roleId : undefined,
      permissions: rows.map(({ permission, allow }) => ({ permission, allow }))
    }
  });
};

const clearChannelPermissions = async (
  channelId: number,
  target: TChannelPermissionTarget,
  actorId: number | null
): Promise<void> => {
  await assertChannelPermissionTarget(channelId, target, 'delete');

  await applyAccessChange(channelId, () => {
    db.transaction((tx) => {
      deleteTargetPermissions(tx, channelId, target);
    });
  });

  eventBus.emit('channel:permissions_updated', {
    channelId,
    target,
    permissions: null
  });

  enqueueActivityLog({
    type: ActivityLogType.DELETED_CHANNEL_PERMISSIONS,
    userId: actorId,
    details: {
      channelId,
      targetUserId: 'userId' in target ? target.userId : undefined,
      targetRoleId: 'roleId' in target ? target.roleId : undefined
    }
  });
};

export {
  assertChannelPermissionTarget,
  clearChannelPermissions,
  setChannelPermissions
};
export type { TChannelPermissionTarget };
