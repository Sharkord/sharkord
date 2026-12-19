import { Permission } from '@sharkord/shared';
import { z } from 'zod';
import { getChannelPermissionOverrides } from '../../db/queries/channels';
import { isDirectMessageChannel } from '../../db/queries/dms';
import { assertChannelAccess } from '../../helpers/assert-channel-access';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const getPermissionsRoute = protectedProcedure
  .input(
    z.object({
      channelId: z.number()
    })
  )
  .query(async ({ input, ctx }) => {
    await ctx.needsPermission(Permission.MANAGE_CHANNEL_PERMISSIONS);

    const isDmChannel = await isDirectMessageChannel(input.channelId);

    invariant(!isDmChannel, {
      code: 'FORBIDDEN',
      message: 'Cannot view DM channel permissions'
    });

    await assertChannelAccess(ctx, input.channelId);

    return getChannelPermissionOverrides(input.channelId);
  });

export { getPermissionsRoute };
