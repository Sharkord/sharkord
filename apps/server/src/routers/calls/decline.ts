import { RateLimiter } from '@sharkord/shared';
import { z } from 'zod';
import { assertDmChannel } from '../../db/queries/dms';
import { declineRingingCall } from '../../helpers/calls';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const declineCallRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.CALL_ACTION })
  .input(z.object({ channelId: z.number() }))
  .mutation(async ({ ctx, input }) => {
    const isDm = await assertDmChannel(input.channelId, ctx.userId);

    invariant(isDm, {
      code: 'BAD_REQUEST',
      message: 'Calls are only available in direct messages'
    });

    const declined = declineRingingCall(input.channelId, ctx.userId);

    invariant(declined, {
      code: 'BAD_REQUEST',
      message: 'Call is no longer ringing'
    });
  });

export { declineCallRoute };
