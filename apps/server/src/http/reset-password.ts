import { ActivityLogType, DisconnectCode, RateLimiter } from '@sharkord/shared';
import chalk from 'chalk';
import { and, eq, sql } from 'drizzle-orm';
import http from 'http';
import z from 'zod';
import { db } from '../db';
import { getSettings } from '../db/queries/server';
import { passwordRecoveryCodes, users } from '../db/schema';
import { getWsInfo } from '../helpers/get-ws-info';
import { getIpBlockKey } from '../helpers/network';
import { isLocalLoginDisabled } from '../helpers/oidc/settings';
import { getLoginLockout, getRateLimit } from '../helpers/rate-limits';
import {
  generateRecoveryCode,
  hashRecoveryCode
} from '../helpers/recovery-codes';
import { safeCompare } from '../helpers/safe-compare';
import { signUserToken } from '../helpers/sign-user-token';
import { logger } from '../logger';
import { enqueueActivityLog } from '../queues/activity-log';
import {
  createFailedAttemptsLimiter,
  createRateLimiter
} from '../utils/rate-limiters/rate-limiter';
import { disconnectUser } from '../utils/wss';
import { HttpValidationError } from './errors';
import {
  enforceHttpRateLimit,
  getJsonBody,
  sendTooManyRequests
} from './helpers';
import { runBeforeLogin } from './run-before-login';

const zBody = z.object({
  identity: z.string().trim().toLowerCase().min(1).max(128),
  code: z.string().min(1).max(64),
  password: z
    .string()
    .min(4, 'Password must be at least 4 characters long')
    .max(128)
});

const resetRateLimiter = createRateLimiter({
  getLimit: () => getRateLimit(RateLimiter.LOGIN)
});

const resetLockout = createFailedAttemptsLimiter({
  getLimit: () => getLoginLockout()
});

const invalidCodeError = (lockoutKey: string | undefined) => {
  if (lockoutKey) {
    resetLockout.recordFailure(lockoutKey);
  }

  return new HttpValidationError('code', 'Invalid identity or recovery code');
};

const resetPasswordRouteHandler = async (
  req: http.IncomingMessage,
  res: http.ServerResponse
) => {
  const connectionInfo = getWsInfo(undefined, req);
  const lockoutKey = connectionInfo?.ip
    ? getIpBlockKey(connectionInfo.ip)
    : undefined;

  if (lockoutKey) {
    const retryAfterMs = resetLockout.getRetryAfterMs(lockoutKey);

    if (retryAfterMs > 0) {
      sendTooManyRequests(
        res,
        retryAfterMs,
        'Too many failed attempts. Please try again later.'
      );

      return;
    }
  }

  const data = zBody.parse(await getJsonBody(req));

  if (isLocalLoginDisabled()) {
    throw new HttpValidationError(
      'identity',
      'This server only accepts sign in through its identity provider'
    );
  }

  const allowed = enforceHttpRateLimit(
    res,
    resetRateLimiter,
    connectionInfo?.ip,
    {
      route: '/reset-password',
      message: 'Too many attempts. Please try again shortly.'
    }
  );

  if (!allowed) return;

  const [settings, user, codeHash] = await Promise.all([
    getSettings(),
    db
      .select({ id: users.id, passwordSet: users.passwordSet })
      .from(users)
      .where(eq(users.identity, data.identity))
      .limit(1)
      .get(),
    hashRecoveryCode(data.code)
  ]);

  if (!user || !user.passwordSet) {
    throw invalidCodeError(lockoutKey);
  }

  const codes = await db
    .select({
      type: passwordRecoveryCodes.type,
      codeHash: passwordRecoveryCodes.codeHash,
      expiresAt: passwordRecoveryCodes.expiresAt
    })
    .from(passwordRecoveryCodes)
    .where(eq(passwordRecoveryCodes.userId, user.id))
    .all();

  const now = Date.now();

  const match = codes.find((code) => {
    if (!safeCompare(code.codeHash, codeHash)) return false;

    if (code.type === 'reset') {
      return (code.expiresAt ?? 0) > now;
    }

    return settings.allowRecoveryCodes;
  });

  if (!match) {
    logger.info(
      `${chalk.dim('[Auth]')} Failed password reset for user "${data.identity}". (IP: ${connectionInfo?.ip || 'unknown'})`
    );

    throw invalidCodeError(lockoutKey);
  }

  await runBeforeLogin({
    identity: data.identity,
    ip: connectionInfo?.ip,
    isExistingUser: true
  });

  const [hashedPassword, nextCode] = await Promise.all([
    Bun.password.hash(data.password),
    settings.allowRecoveryCodes ? generateRecoveryCode() : undefined
  ]);

  const updated = db.transaction((tx) => {
    const consumed = tx
      .delete(passwordRecoveryCodes)
      .where(
        and(
          eq(passwordRecoveryCodes.userId, user.id),
          eq(passwordRecoveryCodes.type, match.type),
          eq(passwordRecoveryCodes.codeHash, match.codeHash)
        )
      )
      .returning({ userId: passwordRecoveryCodes.userId })
      .get();

    if (!consumed) return undefined;

    tx.delete(passwordRecoveryCodes)
      .where(eq(passwordRecoveryCodes.userId, user.id))
      .run();

    if (nextCode) {
      tx.insert(passwordRecoveryCodes)
        .values({
          userId: user.id,
          type: 'personal',
          codeHash: nextCode.codeHash,
          createdAt: now
        })
        .run();
    }

    return tx
      .update(users)
      .set({
        password: hashedPassword,
        tokenVersion: sql`${users.tokenVersion} + 1`
      })
      .where(eq(users.id, user.id))
      .returning({ tokenVersion: users.tokenVersion })
      .get();
  });

  if (!updated) {
    throw invalidCodeError(lockoutKey);
  }

  disconnectUser(user.id, DisconnectCode.KICKED, 'Your password was changed');

  enqueueActivityLog({
    type: ActivityLogType.USER_RESET_PASSWORD,
    userId: user.id,
    details: { codeType: match.type },
    ip: connectionInfo?.ip
  });

  const token = await signUserToken(user.id, updated.tokenVersion);

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({ success: true, token, recoveryCode: nextCode?.code })
  );
};

export { resetPasswordRouteHandler };
