import { RateLimiter } from '@sharkord/shared';
import { z } from 'zod';
import { assertDmChannel } from '../../db/queries/dms';
import { acceptRingingCall } from '../../helpers/calls';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const acceptCallRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.CALL_ACTION })
  .input(z.object({ channelId: z.number() }))
  .mutation(async ({ ctx, input }) => {
    const isDm = await assertDmChannel(input.channelId, ctx.userId);

    invariant(isDm, {
      code: 'BAD_REQUEST',
      message: 'Calls are only available in direct messages'
    });

    const call = acceptRingingCall(input.channelId, ctx.userId);

    invariant(call, {
      code: 'BAD_REQUEST',
      message: 'Call is no longer ringing'
    });

    return call;
  });

export { acceptCallRoute };
