import { RateLimiter } from '@sharkord/shared';
import { z } from 'zod';
import { assertDmChannel } from '../../db/queries/dms';
import { getActiveCallForChannel } from '../../helpers/calls';
import { endDmCallSession } from '../../helpers/remove-user-from-voice';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const endCallRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.CALL_ACTION })
  .input(z.object({ channelId: z.number() }))
  .mutation(async ({ ctx, input }) => {
    const isDm = await assertDmChannel(input.channelId, ctx.userId);

    invariant(isDm, {
      code: 'BAD_REQUEST',
      message: 'Calls are only available in direct messages'
    });

    const call = getActiveCallForChannel(input.channelId);

    invariant(call, {
      code: 'BAD_REQUEST',
      message: 'No active call for this conversation'
    });

    await endDmCallSession(input.channelId);
  });

export { endCallRoute };
