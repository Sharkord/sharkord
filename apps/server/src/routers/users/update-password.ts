import { ActivityLogType, DisconnectCode, RateLimiter } from '@sharkord/shared';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { passwordRecoveryCodes, users } from '../../db/schema';
import { enqueueActivityLog } from '../../queues/activity-log';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const updatePasswordRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.PASSWORD })
  .input(
    z.object({
      currentPassword: z.string().min(4).max(128),
      newPassword: z.string().min(4).max(128),
      confirmNewPassword: z.string().min(4).max(128)
    })
  )
  .mutation(async ({ ctx, input }) => {
    const user = await db
      .select({
        password: users.password,
        passwordSet: users.passwordSet
      })
      .from(users)
      .where(eq(users.id, ctx.userId))
      .get();

    invariant(user, {
      code: 'NOT_FOUND',
      message: 'User not found'
    });

    invariant(user.passwordSet, {
      code: 'FORBIDDEN',
      message:
        'This account signs in through an identity provider, so it has no password to change'
    });

    const currentPasswordValid = await Bun.password.verify(
      input.currentPassword,
      user.password
    );

    if (!currentPasswordValid) {
      ctx.throwValidationError(
        'currentPassword',
        'Current password is incorrect'
      );
    }

    if (input.newPassword !== input.confirmNewPassword) {
      ctx.throwValidationError(
        'confirmNewPassword',
        'New password and confirmation do not match'
      );
    }

    if (input.newPassword === input.currentPassword) {
      ctx.throwValidationError(
        'newPassword',
        'New password must be different from the current one'
      );
    }

    const hashedNewPassword = await Bun.password.hash(input.newPassword);

    db.transaction((tx) => {
      tx.update(users)
        .set({
          password: hashedNewPassword,
          tokenVersion: sql`${users.tokenVersion} + 1`
        })
        .where(eq(users.id, ctx.userId))
        .run();

      tx.delete(passwordRecoveryCodes)
        .where(
          and(
            eq(passwordRecoveryCodes.userId, ctx.userId),
            eq(passwordRecoveryCodes.type, 'reset')
          )
        )
        .run();
    });

    const sockets = ctx.getUserWs(ctx.userId);

    setTimeout(() => {
      sockets.forEach((socket) =>
        socket.close(DisconnectCode.KICKED, 'Your password was changed')
      );
    }, 0);

    enqueueActivityLog({
      type: ActivityLogType.USER_UPDATED_PASSWORD,
      userId: ctx.user.id
    });
  });

export { updatePasswordRoute };
