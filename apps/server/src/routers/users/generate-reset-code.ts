import {
  ActivityLogType,
  DELETED_USER_IDENTITY_AND_NAME,
  OWNER_ROLE_ID,
  Permission,
  type TJoinedRole
} from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { getUserRoles } from '../../db/queries/roles';
import { users } from '../../db/schema';
import { issueRecoveryCode } from '../../helpers/recovery-codes';
import { enqueueActivityLog } from '../../queues/activity-log';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const hasOwnerRole = (userRoles: TJoinedRole[]) =>
  userRoles.some(({ id }) => id === OWNER_ROLE_ID);

const generateResetCodeRoute = protectedProcedure
  .input(z.object({ userId: z.number().int() }))
  .mutation(async ({ ctx, input }) => {
    await ctx.needsPermission(Permission.RESET_USER_PASSWORDS);

    invariant(input.userId !== ctx.userId, {
      code: 'BAD_REQUEST',
      message: 'You cannot generate a reset code for yourself.'
    });

    const targetUser = await db
      .select({
        identity: users.identity,
        passwordSet: users.passwordSet
      })
      .from(users)
      .where(eq(users.id, input.userId))
      .get();

    invariant(
      targetUser && targetUser.identity !== DELETED_USER_IDENTITY_AND_NAME,
      {
        code: 'NOT_FOUND',
        message: 'User not found.'
      }
    );

    const [actorRoles, targetRoles] = await Promise.all([
      getUserRoles(ctx.userId),
      getUserRoles(input.userId)
    ]);

    invariant(!hasOwnerRole(targetRoles), {
      code: 'FORBIDDEN',
      message: 'You cannot generate a reset code for an owner.'
    });

    if (!hasOwnerRole(actorRoles)) {
      const actorPermissions = new Set(
        actorRoles.flatMap(({ permissions }) => permissions)
      );

      const coversTarget = targetRoles.every(({ permissions }) =>
        permissions.every((permission) => actorPermissions.has(permission))
      );

      invariant(coversTarget, {
        code: 'FORBIDDEN',
        message:
          'You cannot generate a reset code for a user with permissions you do not have.'
      });
    }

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
