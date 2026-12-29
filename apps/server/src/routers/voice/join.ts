import {
  ChannelPermission,
  ChannelType,
  Permission,
  RateLimiter,
  ServerEvents,
  type TBeforeVoiceJoinPayload
} from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { publishVoicePresence } from '../../db/publishers';
import { channelUserCan } from '../../db/queries/channels';
import { channels } from '../../db/schema';
import { getActiveCallForChannel } from '../../helpers/calls';
import { ensureDmVoiceRuntime } from '../../helpers/ensure-dm-voice-runtime';
import { markVoiceSession } from '../../helpers/mark-voice-session';
import { removeUserFromVoice } from '../../helpers/remove-user-from-voice';
import {
  consumeVoiceMoveGrant,
  hasVoiceMoveGrant
} from '../../helpers/voice-move-grants';
import { logger } from '../../logger';
import { pluginManager } from '../../plugins';
import { runHook } from '../../plugins/run-hook';
import { VoiceRuntime } from '../../runtimes/voice';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const joinVoiceRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.JOIN_VOICE_CHANNEL })
  .input(
    z.object({
      channelId: z.number(),
      state: z.object({
        micMuted: z.boolean().default(false),
        soundMuted: z.boolean().default(false)
      })
    })
  )
  .mutation(async ({ input, ctx }) => {
    await ctx.needsPermission(Permission.JOIN_VOICE_CHANNELS);

    const movedByModerator = hasVoiceMoveGrant(ctx.user.id, input.channelId);

    if (!movedByModerator) {
      await ctx.needsChannelPermission(input.channelId, ChannelPermission.JOIN);
    }

    const channel = await db
      .select({
        id: channels.id,
        name: channels.name,
        type: channels.type,
        isDm: channels.isDm
      })
      .from(channels)
      .where(eq(channels.id, input.channelId))
      .get();

    invariant(channel, {
      code: 'NOT_FOUND',
      message: 'Channel not found'
    });

    invariant(channel.type === ChannelType.VOICE, {
      code: 'BAD_REQUEST',
      message: 'Channel is not a voice channel'
    });

    if (channel.isDm) {
      const activeCall = getActiveCallForChannel(channel.id);

      invariant(
        activeCall &&
          (activeCall.callerId === ctx.userId ||
            activeCall.calleeId === ctx.userId),
        {
          code: 'FORBIDDEN',
          message: 'No active call for this conversation'
        }
      );
    }

    // a moderator move can land the user in a channel they cannot see, so view is not required
    const canSpeak = await channelUserCan(
      input.channelId,
      ctx.user.id,
      ChannelPermission.SPEAK,
      { ignoreView: true }
    );

    await runHook<TBeforeVoiceJoinPayload, never>({
      entries: pluginManager.getHooks('beforeVoiceJoin'),
      payload: {
        channelId: input.channelId,
        userId: ctx.user.id,
        movedByModerator
      }
    });

    // dm runtimes are created on demand, a regular voice channel has one from startup
    const runtime = channel.isDm
      ? await ensureDmVoiceRuntime(channel.id)
      : VoiceRuntime.findById(input.channelId);

    invariant(runtime, {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Voice runtime not found for this channel'
    });

    const previousRuntime = VoiceRuntime.findRuntimeByUserId(ctx.user.id);

    // rejoining the call the user is already in must not tear down the dm runtime
    if (
      previousRuntime &&
      !(channel.isDm && previousRuntime.id === input.channelId)
    ) {
      await removeUserFromVoice(previousRuntime, ctx.user.id);
    }

    runtime.addUser(ctx.user.id, {
      ...input.state,
      micMuted: input.state.micMuted || !canSpeak
    });

    if (movedByModerator) consumeVoiceMoveGrant(ctx.user.id);

    const state = runtime.getUserState(ctx.user.id);

    ctx.currentVoiceChannelId = channel.id;
    markVoiceSession(ctx, channel.id);
    await publishVoicePresence(runtime, ServerEvents.USER_JOIN_VOICE, {
      channelId: input.channelId,
      userId: ctx.user.id,
      state
    });

    logger.info('%s joined voice channel %s', ctx.user.name, channel.name);

    const router = runtime.getRouter();

    return {
      routerRtpCapabilities: router.rtpCapabilities
    };
  });

export { joinVoiceRoute };
