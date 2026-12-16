import { Permission } from '@sharkord/shared';
import { z } from 'zod';
import { assertChannelAccess } from '../../helpers/assert-channel-access';
import {
  assertChannelPermissionTarget,
  clearChannelPermissions
} from '../../helpers/channel-permissions';
import { protectedProcedure } from '../../utils/trpc';

const deletePermissionsRoute = protectedProcedure
  .input(
    z
      .object({
        channelId: z.number(),
        userId: z.number().optional(),
        roleId: z.number().optional()
      })
      .refine((data) => !!(data.userId || data.roleId), {
        message: 'Either userId or roleId must be provided'
      })
      .refine((data) => !(data.userId && data.roleId), {
        message: 'Cannot specify both userId and roleId'
      })
  )
  .mutation(async ({ input, ctx }) => {
    await ctx.needsPermission(Permission.MANAGE_CHANNEL_PERMISSIONS);

    const target = input.userId
      ? { userId: input.userId }
      : { roleId: input.roleId! };

    await assertChannelPermissionTarget(input.channelId, target, 'delete');
    await assertChannelAccess(ctx, input.channelId);

    await clearChannelPermissions(input.channelId, target, ctx.user.id);
  });

export { deletePermissionsRoute };
