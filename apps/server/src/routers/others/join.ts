import {
  ActivityLogType,
  RateLimiter,
  ServerEvents,
  UserStatus,
  zLocale
} from '@sharkord/shared';
import { randomUUIDv7 } from 'bun';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import {
  getAllChannelUserPermissions,
  getChannelsForUser,
  getChannelsReadStatesForUser
} from '../../db/queries/channels';
import { getDirectMessageConversations } from '../../db/queries/dms';
import { getEmojis } from '../../db/queries/emojis';
import { hasUserJoinedBefore } from '../../db/queries/logins';
import { getRoles } from '../../db/queries/roles';
import { getPublicSettings, getSettings } from '../../db/queries/server';
import { getFollowedThreadsForUser } from '../../db/queries/threads';
import { getPublicUsers } from '../../db/queries/users';
import { categories, users } from '../../db/schema';
import { getPendingCallsForUser } from '../../helpers/calls';
import { getCapabilityAccessRules } from '../../helpers/plugin-capability-access';
import { resolveSessionLocation } from '../../helpers/resolve-session-location';
import { safeCompare } from '../../helpers/safe-compare';
import { shouldAskServerPassword } from '../../helpers/should-ask-server-password';
import { logger } from '../../logger';
import { pluginManager } from '../../plugins';
import { eventBus } from '../../plugins/event-bus';
import { enqueueActivityLog } from '../../queues/activity-log';
import { enqueueLogin } from '../../queues/logins';
import { VoiceRuntime } from '../../runtimes/voice';
import { invariant } from '../../utils/invariant';
import { publicProcedure } from '../../utils/trpc';

const joinServerRoute = publicProcedure
  .meta({ rateLimit: RateLimiter.JOIN_SERVER })
  .input(
    z.object({
      handshakeHash: z.string(),
      password: z.string().optional(),
      locale: zLocale.optional(),
      clientVersion: z.string().max(32).optional()
    })
  )
  .query(async ({ input, ctx }) => {
    invariant(ctx.user, {
      code: 'UNAUTHORIZED',
      message: 'User not authenticated'
    });

    const connectionInfo = ctx.getConnectionInfo();
    const settings = await getSettings();

    const shouldAskForPassword = await shouldAskServerPassword(ctx.user.id, {
      password: settings.password,
      onlyAskForPasswordOnFirstJoin: settings.onlyAskForPasswordOnFirstJoin
    });

    invariant(
      input.handshakeHash &&
        ctx.handshakeHash &&
        input.handshakeHash === ctx.handshakeHash,
      {
        code: 'FORBIDDEN',
        message: 'Invalid handshake hash'
      }
    );

    // constant time, so the response cannot be used to learn the password a character at a
    // time. the column is still plaintext, which is the open half of 4.8
    const passwordMatches =
      !!settings.password &&
      !!input.password &&
      safeCompare(input.password, settings.password);

    invariant(shouldAskForPassword ? passwordMatches : true, {
      code: 'FORBIDDEN',
      message: 'Invalid password'
    });

    ctx.authenticated = true;
    ctx.setWsUserId(ctx.user.id);

    if (input.locale) ctx.locale = input.locale;

    const ownWs = ctx.getOwnWs();

    if (ownWs) {
      ownWs.session = {
        id: randomUUIDv7(),
        connectedAt: Date.now(),
        lastActiveAt: Date.now(),
        voiceChannelId: null,
        ip: connectionInfo?.ip ?? null,
        location: null,
        os: connectionInfo?.os ?? null,
        device: connectionInfo?.device ?? null,
        browser: connectionInfo?.browser ?? null,
        userAgent: connectionInfo?.userAgent ?? null,
        clientVersion: input.clientVersion ?? null,
        desktopVersion: connectionInfo?.desktopVersion ?? null
      };

      resolveSessionLocation(ownWs.session);
    }

    const [
      allCategories,
      channelsForUser,
      publicUsers,
      roles,
      emojis,
      channelPermissions,
      readStates,
      publicSettings,
      pluginsMetadata,
      hasJoinedBefore,
      pluginCapabilityAccess,
      directMessages
    ] = await Promise.all([
      db.select().from(categories),
      getChannelsForUser(ctx.user.id), // filter channels based on permissions and DM participation
      getPublicUsers(true), // return identity to get status of already connected users
      getRoles(),
      getEmojis(),
      getAllChannelUserPermissions(ctx.user.id),
      getChannelsReadStatesForUser(ctx.user.id),
      getPublicSettings(),
      pluginManager.getActivePluginMetadata(),
      hasUserJoinedBefore(ctx.user.id),
      getCapabilityAccessRules(),
      getDirectMessageConversations(ctx.user.id)
    ]);

    const followedThreads = await getFollowedThreadsForUser(
      ctx.user.id,
      channelsForUser.map(({ id }) => id)
    );

    const showWelcomeDialog = settings.showWelcomeDialog && !hasJoinedBefore;

    const processedPublicUsers = publicUsers.map((u) => ({
      ...u,
      status: ctx.getStatusById(u.id),
      _identity: undefined // remove identity before sending to client
    }));

    const foundPublicUser = processedPublicUsers.find(
      (u) => u.id === ctx.user.id
    );

    invariant(foundPublicUser, {
      code: 'NOT_FOUND',
      message: 'User not present in public users'
    });

    logger.info('%s joined the server', ctx.user.name);

    ctx.pubsub.publish(ServerEvents.USER_JOIN, {
      ...foundPublicUser,
      status: UserStatus.ONLINE
    });

    if (connectionInfo?.ip) {
      ctx.saveUserIp(ctx.user.id, connectionInfo.ip);
    }

    const visibleChannelIds = new Set(channelsForUser.map(({ id }) => id));
    const voiceMap = VoiceRuntime.getVoiceMap(visibleChannelIds);
    const externalStreamsMap =
      VoiceRuntime.getExternalStreamsMap(visibleChannelIds);

    await db
      .update(users)
      .set({ lastLoginAt: Date.now() })
      .where(eq(users.id, ctx.user.id));

    enqueueLogin(ctx.user.id, connectionInfo);
    enqueueActivityLog({
      type: ActivityLogType.USER_JOINED,
      userId: ctx.user.id,
      ip: connectionInfo?.ip
    });

    eventBus.emit('user:joined', {
      userId: ctx.user.id,
      username: ctx.user.name
    });

    return {
      categories: allCategories,
      channels: channelsForUser,
      users: processedPublicUsers,
      serverId: settings.serverId,
      serverName: settings.name,
      ownUserId: ctx.user.id,
      ownUserPasswordSet: ctx.user.passwordSet,
      voiceMap,
      roles,
      emojis,
      publicSettings,
      channelPermissions,
      readStates,
      followedThreads,
      directMessages,
      calls: getPendingCallsForUser(ctx.user.id),
      commands: pluginManager.getCommands(),
      pluginIdsWithComponents: pluginManager.getPluginIdsWithComponents(),
      pluginCapabilityAccess,
      pluginsMetadata,
      externalStreamsMap,
      showWelcomeDialog
    };
  });

export { joinServerRoute };
