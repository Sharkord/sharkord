import { Permission, RateLimiter, UserStatus } from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import {
  assertDmChannel,
  getDirectMessageChannelParticipantIds
} from '../../db/queries/dms';
import { users } from '../../db/schema';
import { createRingingCall, getCallForUser } from '../../helpers/calls';
import { VoiceRuntime } from '../../runtimes/voice';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const startCallRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.CALL_START })
  .input(
    z.object({
      channelId: z.number(),
      type: z.enum(['voice', 'video']).default('voice')
    })
  )
  .mutation(async ({ ctx, input }) => {
    await ctx.needsPermission(Permission.JOIN_VOICE_CHANNELS);

    const isDm = await assertDmChannel(input.channelId, ctx.userId);

    invariant(isDm, {
      code: 'BAD_REQUEST',
      message: 'Calls are only available in direct messages'
    });

    const participantIds = await getDirectMessageChannelParticipantIds(
      input.channelId
    );

    const calleeId = participantIds.find((id) => id !== ctx.userId);

    invariant(participantIds.length === 2 && calleeId !== undefined, {
      code: 'BAD_REQUEST',
      message: 'This conversation cannot be called'
    });

    const targetUser = await db
      .select({ id: users.id, banned: users.banned })
      .from(users)
      .where(eq(users.id, calleeId))
      .limit(1)
      .get();

    invariant(targetUser && !targetUser.banned, {
      code: 'NOT_FOUND',
      message: 'User not found'
    });

    invariant(!getCallForUser(ctx.userId), {
      code: 'CONFLICT',
      message: 'You are already in a call'
    });

    invariant(!getCallForUser(calleeId), {
      code: 'CONFLICT',
      message: 'User is already in a call'
    });

    invariant(!VoiceRuntime.findRuntimeByUserId(ctx.userId), {
      code: 'BAD_REQUEST',
      message: 'Leave your current voice channel before starting a call'
    });

    invariant(ctx.getStatusById(calleeId) === UserStatus.ONLINE, {
      code: 'BAD_REQUEST',
      message: 'User is offline'
    });

    return createRingingCall({
      channelId: input.channelId,
      callerId: ctx.userId,
      calleeId,
      type: input.type,
      startedAt: Date.now()
    });
  });

export { startCallRoute };
