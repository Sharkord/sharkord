import {
  ActivityLogType,
  OWNER_ROLE_ID,
  Permission,
  sha256
} from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { initTest } from '../../__tests__/helpers';
import { tdb } from '../../__tests__/setup';
import {
  activityLog,
  passwordRecoveryCodes,
  rolePermissions,
  roles,
  settings,
  userRoles,
  users
} from '../../db/schema';
import { drainActivityLogQueue } from '../../queues/activity-log';

const getCodeRow = (userId: number, type: 'personal' | 'reset') =>
  tdb
    .select()
    .from(passwordRecoveryCodes)
    .where(
      and(
        eq(passwordRecoveryCodes.userId, userId),
        eq(passwordRecoveryCodes.type, type)
      )
    )
    .get();

// user 2 and the other plain members hold only the default role, the moderator does not
const grantResetToDefaultRole = async () => {
  const defaultRole = await tdb
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.isDefault, true))
    .get();

  await tdb.insert(rolePermissions).values({
    roleId: defaultRole!.id,
    permission: Permission.RESET_USER_PASSWORDS,
    createdAt: Date.now()
  });
};

const hashCode = (code: string) => sha256(code.replace(/-/g, ''));

describe('users.generateRecoveryCode', () => {
  test('should store only the hash of the returned code', async () => {
    const { caller } = await initTest(2);

    const { code } = await caller.users.generateRecoveryCode({
      password: 'password123'
    });

    expect(code).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/);

    const row = await getCodeRow(2, 'personal');

    expect(row?.codeHash).toBe(await hashCode(code));
    expect(row?.expiresAt).toBeNull();
  });

  test('should replace the previous code', async () => {
    const { caller } = await initTest(2);

    const { code: first } = await caller.users.generateRecoveryCode({
      password: 'password123'
    });
    const { code: second } = await caller.users.generateRecoveryCode({
      password: 'password123'
    });

    expect(second).not.toBe(first);

    const rows = await tdb
      .select()
      .from(passwordRecoveryCodes)
      .where(eq(passwordRecoveryCodes.userId, 2))
      .all();

    expect(rows).toHaveLength(1);
    expect(rows[0]!.codeHash).toBe(await hashCode(second));
  });

  test('should reject a wrong password', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.users.generateRecoveryCode({ password: 'wrongpassword' })
    ).rejects.toThrow('Password is incorrect');

    expect(await getCodeRow(2, 'personal')).toBeUndefined();
  });

  test('should reject when recovery codes are disabled', async () => {
    await tdb.update(settings).set({ allowRecoveryCodes: false });

    const { caller } = await initTest(2);

    await expect(
      caller.users.generateRecoveryCode({ password: 'password123' })
    ).rejects.toThrow('Recovery codes are disabled on this server');
  });

  test('should reject an account that signs in through an identity provider', async () => {
    await tdb.update(users).set({ passwordSet: false }).where(eq(users.id, 2));

    const { caller } = await initTest(2);

    await expect(
      caller.users.generateRecoveryCode({ password: 'password123' })
    ).rejects.toThrow(
      'This account signs in through an identity provider, so it has no password to recover'
    );
  });

  test('should reject an empty password', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.users.generateRecoveryCode({ password: '' })
    ).rejects.toThrow();
  });
});

describe('users.generateResetCode', () => {
  test('should store a reset code that expires in 15 minutes', async () => {
    const { caller } = await initTest(1);
    const before = Date.now();

    const { code, expiresAt } = await caller.users.generateResetCode({
      userId: 2
    });

    const row = await getCodeRow(2, 'reset');

    expect(row?.codeHash).toBe(await hashCode(code));
    expect(row?.expiresAt).toBe(expiresAt);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 15 * 60 * 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 15 * 60 * 1000);
  });

  test('should leave the personal code of the user alone', async () => {
    const { caller: user } = await initTest(2);
    const { caller: owner } = await initTest(1);

    const { code } = await user.users.generateRecoveryCode({
      password: 'password123'
    });

    await owner.users.generateResetCode({ userId: 2 });

    const row = await getCodeRow(2, 'personal');

    expect(row?.codeHash).toBe(await hashCode(code));
  });

  test('should replace a previous reset code', async () => {
    const { caller } = await initTest(1);

    await caller.users.generateResetCode({ userId: 2 });
    const { code } = await caller.users.generateResetCode({ userId: 2 });

    const rows = await tdb
      .select()
      .from(passwordRecoveryCodes)
      .where(eq(passwordRecoveryCodes.userId, 2))
      .all();

    expect(rows).toHaveLength(1);
    expect(rows[0]!.codeHash).toBe(await hashCode(code));
  });

  test('should work while personal recovery codes are disabled', async () => {
    await tdb.update(settings).set({ allowRecoveryCodes: false });

    const { caller } = await initTest(1);

    await caller.users.generateResetCode({ userId: 2 });

    expect(await getCodeRow(2, 'reset')).toBeDefined();
  });

  test('should log who generated the code', async () => {
    const { caller } = await initTest(1);

    await caller.users.generateResetCode({ userId: 2 });

    await drainActivityLogQueue();

    const entry = await tdb
      .select({ userId: activityLog.userId, details: activityLog.details })
      .from(activityLog)
      .where(eq(activityLog.type, ActivityLogType.USER_RESET_CODE_GENERATED))
      .get();

    expect(entry?.userId).toBe(2);
    expect(entry?.details).toEqual({ generatedBy: 1 });
  });

  test('should reject a user without the permission', async () => {
    // the moderator manages users, which is not enough on its own
    const { caller } = await initTest(5);

    await expect(caller.users.generateResetCode({ userId: 2 })).rejects.toThrow(
      'Insufficient permissions'
    );

    expect(await getCodeRow(2, 'reset')).toBeUndefined();
  });

  test('should let a non-owner with the permission reset a user without extra permissions', async () => {
    await grantResetToDefaultRole();

    const { caller } = await initTest(2);

    const { code } = await caller.users.generateResetCode({ userId: 3 });

    const row = await getCodeRow(3, 'reset');

    expect(row?.codeHash).toBe(await hashCode(code));
  });

  test('should reject a non-owner resetting a user with permissions they lack', async () => {
    await grantResetToDefaultRole();

    const { caller } = await initTest(2);

    await expect(caller.users.generateResetCode({ userId: 5 })).rejects.toThrow(
      'You cannot generate a reset code for a user with permissions you do not have.'
    );

    expect(await getCodeRow(5, 'reset')).toBeUndefined();
  });

  test('should reject generating a code for yourself', async () => {
    const { caller } = await initTest(1);

    await expect(caller.users.generateResetCode({ userId: 1 })).rejects.toThrow(
      'You cannot generate a reset code for yourself.'
    );
  });

  test('should reject an unknown user', async () => {
    const { caller } = await initTest(1);

    await expect(
      caller.users.generateResetCode({ userId: 9999 })
    ).rejects.toThrow('User not found.');
  });

  test('should reject generating a code for an owner, even as an owner', async () => {
    await tdb
      .insert(userRoles)
      .values({ userId: 2, roleId: OWNER_ROLE_ID, createdAt: Date.now() });

    const { caller } = await initTest(1);

    await expect(caller.users.generateResetCode({ userId: 2 })).rejects.toThrow(
      'You cannot generate a reset code for an owner.'
    );
  });

  test('should reject an account that signs in through an identity provider', async () => {
    await tdb.update(users).set({ passwordSet: false }).where(eq(users.id, 2));

    const { caller } = await initTest(1);

    await expect(caller.users.generateResetCode({ userId: 2 })).rejects.toThrow(
      'This account signs in through an identity provider, so it has no password to reset.'
    );
  });
});
