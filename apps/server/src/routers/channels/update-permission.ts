import { ChannelPermission, Permission } from '@sharkord/shared';
import { z } from 'zod';
import { assertChannelAccess } from '../../helpers/assert-channel-access';
import {
  assertChannelPermissionTarget,
  setChannelPermissions
} from '../../helpers/channel-permissions';
import { protectedProcedure } from '../../utils/trpc';

const updatePermissionsRoute = protectedProcedure
  .input(
    z
      .object({
        channelId: z.number(),
        userId: z.number().optional(),
        roleId: z.number().optional(),
        isCreate: z.boolean().optional().default(false),
        permissions: z.array(z.enum(ChannelPermission)).default([])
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

    await assertChannelPermissionTarget(input.channelId, target, 'update');
    await assertChannelAccess(ctx, input.channelId);

    const permissions = input.isCreate ? [] : input.permissions;

    await setChannelPermissions(
      input.channelId,
      target,
      permissions,
      ctx.user.id
    );
  });

export { updatePermissionsRoute };
