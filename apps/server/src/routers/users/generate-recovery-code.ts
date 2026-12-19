import { RateLimiter } from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { getSettings } from '../../db/queries/server';
import { users } from '../../db/schema';
import { issueRecoveryCode } from '../../helpers/recovery-codes';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const generateRecoveryCodeRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.PASSWORD })
  .input(
    z.object({
      password: z.string().min(1).max(128)
    })
  )
  .mutation(async ({ ctx, input }) => {
    const [user, settings] = await Promise.all([
      db
        .select({ password: users.password, passwordSet: users.passwordSet })
        .from(users)
        .where(eq(users.id, ctx.userId))
        .get(),
      getSettings()
    ]);

    invariant(user, {
      code: 'NOT_FOUND',
      message: 'User not found'
    });

    invariant(user.passwordSet, {
      code: 'FORBIDDEN',
      message:
        'This account signs in through an identity provider, so it has no password to recover'
    });

    invariant(settings.allowRecoveryCodes, {
      code: 'FORBIDDEN',
      message: 'Recovery codes are disabled on this server'
    });

    const passwordValid = await Bun.password.verify(
      input.password,
      user.password
    );

    if (!passwordValid) {
      ctx.throwValidationError('password', 'Password is incorrect');
    }

    const { code } = await issueRecoveryCode(ctx.userId, 'personal');

    return { code };
  });

export { generateRecoveryCodeRoute };
