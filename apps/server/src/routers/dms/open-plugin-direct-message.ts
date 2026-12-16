import { Permission, zPluginId } from '@sharkord/shared';
import { z } from 'zod';
import { getOrCreatePluginDirectMessage } from '../../helpers/plugin-direct-messages';
import { pluginManager } from '../../plugins';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const openPluginDirectMessageRoute = protectedProcedure
  .input(
    z.object({
      pluginId: zPluginId
    })
  )
  .mutation(async ({ ctx, input }) => {
    await ctx.needsPermission(Permission.USE_PLUGINS);

    invariant(pluginManager.acceptsDirectMessages(input.pluginId), {
      code: 'NOT_FOUND',
      message: 'Plugin not found'
    });

    const channelId = await getOrCreatePluginDirectMessage(
      ctx.userId,
      input.pluginId,
      true
    );

    return { channelId };
  });

export { openPluginDirectMessageRoute };
