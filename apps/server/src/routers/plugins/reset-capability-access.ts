import {
  ActivityLogType,
  CONFIGURABLE_PLUGIN_CAPABILITIES,
  Permission,
  zPluginId
} from '@sharkord/shared';
import z from 'zod';
import { publishCapabilityAccess } from '../../db/publishers';
import { deleteCapabilityAccess } from '../../db/queries/plugin-capabilities';
import { assertCanManageCapability } from '../../helpers/plugin-capability-access';
import { enqueueActivityLog } from '../../queues/activity-log';
import { protectedProcedure } from '../../utils/trpc';

const resetCapabilityAccessRoute = protectedProcedure
  .input(
    z.object({
      pluginId: zPluginId,
      type: z.enum(CONFIGURABLE_PLUGIN_CAPABILITIES),
      name: z.string().min(1).max(100)
    })
  )
  .mutation(async ({ ctx, input }) => {
    await ctx.needsPermission(Permission.MANAGE_PLUGIN_PERMISSIONS);

    await assertCanManageCapability(
      ctx,
      input.pluginId,
      input.type,
      input.name
    );

    await deleteCapabilityAccess(input.pluginId, input.type, input.name);

    publishCapabilityAccess();

    enqueueActivityLog({
      type: ActivityLogType.PLUGIN_CAPABILITY_ACCESS_RESET,
      userId: ctx.user.id,
      details: {
        pluginId: input.pluginId,
        capability: `${input.type}:${input.name}`
      }
    });
  });

export { resetCapabilityAccessRoute };
