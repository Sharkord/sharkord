import {
  ActivityLogType,
  DELETED_USER_IDENTITY_AND_NAME,
  OWNER_ROLE_ID
} from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { getUserRoleIds } from '../../db/queries/roles';
import { users } from '../../db/schema';
import { issueRecoveryCode } from '../../helpers/recovery-codes';
import { enqueueActivityLog } from '../../queues/activity-log';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const generateResetCodeRoute = protectedProcedure
  .input(z.object({ userId: z.number().int() }))
  .mutation(async ({ ctx, input }) => {
    const actorRoleIds = await getUserRoleIds(ctx.userId);

    invariant(actorRoleIds.includes(OWNER_ROLE_ID), {
      code: 'FORBIDDEN',
      message: 'Only the server owner can generate password reset codes.'
    });

    invariant(input.userId !== ctx.userId, {
      code: 'BAD_REQUEST',
      message: 'You cannot generate a reset code for yourself.'
    });

    const [targetUser, targetRoleIds] = await Promise.all([
      db
        .select({
          identity: users.identity,
          passwordSet: users.passwordSet
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .get(),
      getUserRoleIds(input.userId)
    ]);

    invariant(
      targetUser && targetUser.identity !== DELETED_USER_IDENTITY_AND_NAME,
      {
        code: 'NOT_FOUND',
        message: 'User not found.'
      }
    );

    invariant(!targetRoleIds.includes(OWNER_ROLE_ID), {
      code: 'FORBIDDEN',
      message: 'You cannot generate a reset code for another owner.'
    });

    invariant(targetUser.passwordSet, {
      code: 'BAD_REQUEST',
      message:
        'This account signs in through an identity provider, so it has no password to reset.'
    });

    const { code, expiresAt } = await issueRecoveryCode(input.userId, 'reset');

    enqueueActivityLog({
      type: ActivityLogType.USER_RESET_CODE_GENERATED,
      userId: input.userId,
      details: { generatedBy: ctx.userId }
    });

    return { code, expiresAt };
  });

export { generateResetCodeRoute };
