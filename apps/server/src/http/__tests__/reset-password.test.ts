import {
  ActivityLogType,
  DisconnectCode,
  RateLimiter,
  sha256
} from '@sharkord/shared';
import { describe, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { createFakeSocket, initTest, login } from '../../__tests__/helpers';
import { TEST_SECRET_TOKEN } from '../../__tests__/seed';
import { tdb, testsBaseUrl } from '../../__tests__/setup';
import { getUserByToken } from '../../db/queries/users';
import {
  activityLog,
  passwordRecoveryCodes,
  settings,
  users
} from '../../db/schema';
import * as oidcSettings from '../../helpers/oidc/settings';
import { getLoginLockout, getRateLimit } from '../../helpers/rate-limits';
import { pluginManager } from '../../plugins';
import { drainActivityLogQueue } from '../../queues/activity-log';
import { trackUserSocket } from '../../utils/wss';

type TResetResponse = {
  success: boolean;
  token: string;
  recoveryCode?: string;
  error?: string;
  errors?: Record<string, string>;
};

const resetPassword = async (
  identity: string,
  code: string,
  password: string
) => {
  const response = await fetch(`${testsBaseUrl}/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity, code, password })
  });

  return {
    status: response.status,
    data: (await response.json()) as TResetResponse
  };
};

const getPersonalCode = async () => {
  const { caller } = await initTest(2);
  const { code } = await caller.users.generateRecoveryCode({
    password: 'password123'
  });

  return code;
};

const getResetCode = async () => {
  const { caller } = await initTest(1);
  const { code } = await caller.users.generateResetCode({ userId: 2 });

  return code;
};

const getCodeRows = () =>
  tdb
    .select()
    .from(passwordRecoveryCodes)
    .where(eq(passwordRecoveryCodes.userId, 2))
    .all();

describe('/reset-password', () => {
  test('should leave the password and code intact when a login hook rejects recovery', async () => {
    const code = await getPersonalCode();

    pluginManager.registerHook(
      'beforeLogin',
      'test-plugin',
      async (payload) => {
        if (payload.identity === 'testuser' && payload.isExistingUser) {
          return { reject: 'Login denied' };
        }
      }
    );

    try {
      const { status, data } = await resetPassword(
        'testuser',
        code,
        'newpass456'
      );

      expect(status).toBe(400);
      expect(data.errors).toHaveProperty('identity', 'Login denied');
      expect(data.token).toBeUndefined();
    } finally {
      pluginManager.clearHooks();
    }

    expect((await login('testuser', 'password123')).status).toBe(200);
    expect((await resetPassword('testuser', code, 'newpass456')).status).toBe(
      200
    );
  });

  test('changing a password invalidates only the administrator reset code', async () => {
    const personalCode = await getPersonalCode();
    const resetCode = await getResetCode();
    const { caller } = await initTest(2);

    await caller.users.updatePassword({
      currentPassword: 'password123',
      newPassword: 'newpass456',
      confirmNewPassword: 'newpass456'
    });

    const { status, data } = await resetPassword(
      'testuser',
      resetCode,
      'anotherpass'
    );

    expect(status).toBe(400);
    expect(data.errors).toHaveProperty(
      'code',
      'Invalid identity or recovery code'
    );
    expect(
      (await resetPassword('testuser', personalCode, 'anotherpass')).status
    ).toBe(200);
  });

  test('should set the new password with a personal code', async () => {
    const code = await getPersonalCode();

    const { status, data } = await resetPassword(
      'testuser',
      code,
      'newpass456'
    );

    expect(status).toBe(200);
    expect(data.success).toBe(true);

    expect((await login('testuser', 'newpass456')).status).toBe(200);
    expect((await login('testuser', 'password123')).status).toBe(400);
  });

  test('should set the new password with an owner reset code', async () => {
    const code = await getResetCode();

    const { status } = await resetPassword('testuser', code, 'newpass456');

    expect(status).toBe(200);
    expect((await login('testuser', 'newpass456')).status).toBe(200);
  });

  test('should accept a code regardless of case, spaces and dashes', async () => {
    const code = await getPersonalCode();
    const typed = code.toLowerCase().replace(/-/g, ' ');

    const { status } = await resetPassword('testuser', typed, 'newpass456');

    expect(status).toBe(200);
  });

  test('should return a token that signs the user in', async () => {
    const code = await getPersonalCode();

    const { data } = await resetPassword('testuser', code, 'newpass456');

    const decoded = jwt.verify(data.token, await sha256(TEST_SECRET_TOKEN));

    expect(decoded).toHaveProperty('userId', 2);
    expect(await getUserByToken(data.token)).toBeDefined();
  });

  test('should end every existing session of the user', async () => {
    const code = await getPersonalCode();
    const socket = createFakeSocket();

    trackUserSocket(2, socket);

    await resetPassword('testuser', code, 'newpass456');

    expect(socket.closes).toEqual([
      { code: DisconnectCode.KICKED, reason: 'Your password was changed' }
    ]);

    const row = await tdb
      .select({ tokenVersion: users.tokenVersion })
      .from(users)
      .where(eq(users.id, 2))
      .get();

    expect(row?.tokenVersion).toBe(1);
  });

  test('should replace every code of the user with a new personal code', async () => {
    const personalCode = await getPersonalCode();
    const resetCode = await getResetCode();

    const { data } = await resetPassword('testuser', resetCode, 'newpass456');

    expect(data.recoveryCode).toBeDefined();
    expect(data.recoveryCode).not.toBe(personalCode);

    const rows = await getCodeRows();

    expect(rows).toHaveLength(1);
    expect(rows[0]!.type).toBe('personal');

    const reused = await resetPassword('testuser', personalCode, 'other789');

    expect(reused.status).toBe(400);

    const { status } = await resetPassword(
      'testuser',
      data.recoveryCode!,
      'other789'
    );

    expect(status).toBe(200);
  });

  test('should not issue a new personal code while recovery codes are disabled', async () => {
    const code = await getResetCode();

    await tdb.update(settings).set({ allowRecoveryCodes: false });

    const { status, data } = await resetPassword(
      'testuser',
      code,
      'newpass456'
    );

    expect(status).toBe(200);
    expect(data.recoveryCode).toBeUndefined();
    expect(await getCodeRows()).toHaveLength(0);
  });

  test('should only accept a code once', async () => {
    const code = await getResetCode();

    expect((await resetPassword('testuser', code, 'newpass456')).status).toBe(
      200
    );

    const { status, data } = await resetPassword('testuser', code, 'other789');

    expect(status).toBe(400);
    expect(data.errors).toHaveProperty(
      'code',
      'Invalid identity or recovery code'
    );
  });

  test('should let only one of two concurrent requests use a code', async () => {
    const code = await getResetCode();

    const results = await Promise.all([
      resetPassword('testuser', code, 'first456'),
      resetPassword('testuser', code, 'second789')
    ]);

    const statuses = results.map(({ status }) => status).sort();

    expect(statuses).toEqual([200, 400]);
  });

  test('should log the reset with the kind of code used', async () => {
    const code = await getResetCode();

    await resetPassword('testuser', code, 'newpass456');

    await drainActivityLogQueue();

    const entry = await tdb
      .select({ userId: activityLog.userId, details: activityLog.details })
      .from(activityLog)
      .where(eq(activityLog.type, ActivityLogType.USER_RESET_PASSWORD))
      .get();

    expect(entry?.userId).toBe(2);
    expect(entry?.details).toEqual({ codeType: 'reset' });
  });

  test('should reject a wrong code', async () => {
    await getPersonalCode();

    const { status, data } = await resetPassword(
      'testuser',
      'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA',
      'newpass456'
    );

    expect(status).toBe(400);
    expect(data.errors).toHaveProperty(
      'code',
      'Invalid identity or recovery code'
    );
    expect((await login('testuser', 'password123')).status).toBe(200);
  });

  test('should give an unknown identity the same error as a wrong code', async () => {
    const { status, data } = await resetPassword(
      'nobody',
      'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA',
      'newpass456'
    );

    expect(status).toBe(400);
    expect(data.errors).toHaveProperty(
      'code',
      'Invalid identity or recovery code'
    );
  });

  test('should reject a code that belongs to another user', async () => {
    const code = await getPersonalCode();

    const { status } = await resetPassword('testowner', code, 'newpass456');

    expect(status).toBe(400);
    expect((await login('testowner', 'password123')).status).toBe(200);
  });

  test('should reject an expired reset code', async () => {
    const code = await getResetCode();
    const now = Date.now();

    spyOn(Date, 'now').mockImplementation(() => now + 15 * 60 * 1000 + 1);

    const { status } = await resetPassword('testuser', code, 'newpass456');

    expect(status).toBe(400);
  });

  test('should reject a personal code while recovery codes are disabled, and accept it again once they are back on', async () => {
    const code = await getPersonalCode();

    await tdb.update(settings).set({ allowRecoveryCodes: false });

    expect((await resetPassword('testuser', code, 'newpass456')).status).toBe(
      400
    );

    await tdb.update(settings).set({ allowRecoveryCodes: true });

    expect((await resetPassword('testuser', code, 'newpass456')).status).toBe(
      200
    );
  });

  test('should reject an account that signs in through an identity provider', async () => {
    const code = await getResetCode();

    await tdb.update(users).set({ passwordSet: false }).where(eq(users.id, 2));

    const { status } = await resetPassword('testuser', code, 'newpass456');

    expect(status).toBe(400);
  });

  test('should reject resets while local login is disabled', async () => {
    const code = await getResetCode();

    spyOn(oidcSettings, 'isLocalLoginDisabled').mockReturnValue(true);

    const { status, data } = await resetPassword(
      'testuser',
      code,
      'newpass456'
    );

    expect(status).toBe(400);
    expect(data.errors).toHaveProperty(
      'identity',
      'This server only accepts sign in through its identity provider'
    );
  });

  test('should reject a password that is too short', async () => {
    const code = await getResetCode();

    const { status } = await resetPassword('testuser', code, 'abc');

    expect(status).toBe(400);
    expect(await getCodeRows()).toHaveLength(1);
  });

  test('should lock an ip out after repeated wrong codes, even with a valid one', async () => {
    const code = await getResetCode();
    let now = Date.now();

    spyOn(Date, 'now').mockImplementation(() => now);

    for (let i = 0; i < getLoginLockout().maxFailures; i++) {
      if (i % getRateLimit(RateLimiter.LOGIN).maxRequests === 0) {
        now += getRateLimit(RateLimiter.LOGIN).windowMs;
      }

      await resetPassword('testuser', 'wrong', 'newpass456');
    }

    now += getRateLimit(RateLimiter.LOGIN).windowMs;

    const { status, data } = await resetPassword(
      'testuser',
      code,
      'newpass456'
    );

    expect(status).toBe(429);
    expect(data.error).toBe(
      'Too many failed attempts. Please try again later.'
    );
  });
});
