import { ActivityLogType, Permission } from '@sharkord/shared';
import { z } from 'zod';
import { deleteRoleAndFallbackUsers } from '../../db/mutations/roles';
import { publishRole } from '../../db/publishers';
import { getDefaultRole, getRole } from '../../db/queries/roles';
import { stopRevokedVoiceStreams } from '../../helpers/voice-stream-permissions';
import { eventBus } from '../../plugins/event-bus';
import { enqueueActivityLog } from '../../queues/activity-log';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const deleteRoleRoute = protectedProcedure
  .input(
    z.object({
      roleId: z.number()
    })
  )
  .mutation(async ({ input, ctx }) => {
    await ctx.needsPermission(Permission.MANAGE_ROLES);

    const role = await getRole(input.roleId);

    invariant(role, {
      code: 'NOT_FOUND',
      message: 'Role not found'
    });
    invariant(!role.isPersistent, {
      code: 'FORBIDDEN',
      message: 'Cannot delete a persistent role'
    });
    invariant(!role.isDefault, {
      code: 'FORBIDDEN',
      message: 'Cannot delete the default role'
    });
    invariant(await ctx.hasPermission(role.permissions), {
      code: 'FORBIDDEN',
      message: 'You cannot delete a role with permissions that you do not have.'
    });

    const defaultRole = await getDefaultRole();

    invariant(defaultRole, {
      code: 'NOT_FOUND',
      message: 'Default role not found'
    });

    deleteRoleAndFallbackUsers(role.id, defaultRole.id);

    publishRole(role.id, 'delete');

    await stopRevokedVoiceStreams();

    eventBus.emit('role:deleted', { roleId: role.id, name: role.name });

    enqueueActivityLog({
      type: ActivityLogType.DELETED_ROLE,
      userId: ctx.user.id,
      details: {
        roleId: role.id,
        roleName: role.name
      }
    });
  });

export { deleteRoleRoute };
