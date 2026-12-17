import { OWNER_ROLE_ID, Permission } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { initTest } from '../../__tests__/helpers';
import { tdb } from '../../__tests__/setup';
import { invites, rolePermissions } from '../../db/schema';
import { eventBus } from '../../plugins/event-bus';

describe('invites router', () => {
  test('should throw when user lacks permissions (getAll)', async () => {
    const { caller } = await initTest(2);

    await expect(caller.invites.getAll()).rejects.toThrow(
      'Insufficient permissions'
    );
  });

  test('should throw when user lacks permissions (add)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.invites.add({
        maxUses: 10
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should throw when user lacks permissions (delete)', async () => {
    const { caller } = await initTest(2);

    await expect(
      caller.invites.delete({
        inviteId: 1
      })
    ).rejects.toThrow('Insufficient permissions');
  });

  test('should get all invites', async () => {
    const { caller } = await initTest();

    const invites = await caller.invites.getAll();

    expect(invites).toBeDefined();
    expect(Array.isArray(invites)).toBe(true);
  });

  test('should create new invite with default values', async () => {
    const { caller } = await initTest();

    await caller.invites.add({});

    const invites = await caller.invites.getAll();

    expect(invites.length).toBeGreaterThan(0);

    const newInvite = invites[invites.length - 1];
    expect(newInvite).toBeDefined();
    expect(newInvite!.code).toBeDefined();
    expect(newInvite!.code.length).toBeGreaterThan(0);
    expect(newInvite!.maxUses).toBeNull();
    expect(newInvite!.uses).toBe(0);
    expect(newInvite!.expiresAt).toBeNull();
  });

  test('should create new invite with custom maxUses', async () => {
    const { caller } = await initTest();

    await caller.invites.add({
      maxUses: 5
    });

    const invites = await caller.invites.getAll();
    const newInvite = invites[invites.length - 1];

    expect(newInvite).toBeDefined();
    expect(newInvite!.maxUses).toBe(5);
  });

  test('should create new invite with custom code', async () => {
    const { caller } = await initTest();

    await caller.invites.add({
      code: 'custom-code-123'
    });

    const invites = await caller.invites.getAll();
    const newInvite = invites.find((i) => i.code === 'custom-code-123');

    expect(newInvite).toBeDefined();
    expect(newInvite?.code).toBe('custom-code-123');
  });

  test('should create new invite with expiration', async () => {
    const { caller } = await initTest();

    const expiresAt = Date.now() + 86400000; // 1 day from now

    await caller.invites.add({
      expiresAt
    });

    const invites = await caller.invites.getAll();
    const newInvite = invites[invites.length - 1];

    expect(newInvite).toBeDefined();
    expect(newInvite!.expiresAt).toBe(expiresAt);
  });

  test('should throw error when creating invite with duplicate code', async () => {
    const { caller } = await initTest();

    await caller.invites.add({
      code: 'duplicate-code'
    });

    await expect(
      caller.invites.add({
        code: 'duplicate-code'
      })
    ).rejects.toThrow('An invite with this code already exists');
  });

  test('should delete existing invite', async () => {
    const { caller } = await initTest();

    await caller.invites.add({
      code: 'to-be-deleted'
    });

    const invitesBefore = await caller.invites.getAll();
    const inviteToDelete = invitesBefore.find(
      (i) => i.code === 'to-be-deleted'
    );

    expect(inviteToDelete).toBeDefined();

    await caller.invites.delete({
      inviteId: inviteToDelete!.id
    });

    const invitesAfter = await caller.invites.getAll();
    const deletedInvite = invitesAfter.find((i) => i.code === 'to-be-deleted');

    expect(deletedInvite).toBeUndefined();
  });

  test('should throw error when deleting non-existing invite', async () => {
    const { caller } = await initTest();

    await expect(
      caller.invites.delete({
        inviteId: 999999
      })
    ).rejects.toThrow('Invite not found');
  });

  test('should create multiple invites', async () => {
    const { caller } = await initTest();

    const initialInvites = await caller.invites.getAll();
    const initialCount = initialInvites.length;

    await caller.invites.add({ code: 'invite-1' });
    await caller.invites.add({ code: 'invite-2' });
    await caller.invites.add({ code: 'invite-3' });

    const finalInvites = await caller.invites.getAll();

    expect(finalInvites.length).toBe(initialCount + 3);
  });

  test('should create invite with a valid roleId', async () => {
    const { caller } = await initTest();

    // roleId 1 is the Owner role created during seed
    const invite = await caller.invites.add({
      code: 'role-invite-1',
      roleId: 1
    });

    expect(invite).toBeDefined();
    expect(invite.roleId).toBe(1);
  });

  test('should throw error when creating invite with invalid roleId', async () => {
    const { caller } = await initTest();

    await expect(
      caller.invites.add({
        code: 'bad-role-invite',
        roleId: 999999
      })
    ).rejects.toThrow('Role not found');
  });

  test('should return role info in getAll for invite with roleId', async () => {
    const { caller } = await initTest();

    await caller.invites.add({
      code: 'role-invite-2',
      roleId: 1
    });

    const invites = await caller.invites.getAll();
    const inviteWithRole = invites.find((i) => i.code === 'role-invite-2');

    expect(inviteWithRole).toBeDefined();
    expect(inviteWithRole!.role).toBeDefined();
    expect(inviteWithRole!.role).not.toBeNull();
    expect(inviteWithRole!.role!.id).toBe(1);
    expect(inviteWithRole!.role!.name).toBeDefined();
    expect(inviteWithRole!.role!.color).toBeDefined();
  });

  test('should reject an invite code that is not url safe', async () => {
    const { caller } = await initTest();

    await expect(
      caller.invites.add({
        code: 'bad/code with spaces'
      })
    ).rejects.toThrow('Invalid invite code');
  });

  test('should reject an expiration date in the past', async () => {
    const { caller } = await initTest();

    await expect(
      caller.invites.add({
        code: 'expired-invite',
        expiresAt: Date.now() - 1000
      })
    ).rejects.toThrow('The expiration date must be in the future');
  });

  test('should return null role for invite without roleId', async () => {
    const { caller } = await initTest();

    await caller.invites.add({
      code: 'no-role-invite'
    });

    const invites = await caller.invites.getAll();
    const inviteWithoutRole = invites.find((i) => i.code === 'no-role-invite');

    expect(inviteWithoutRole).toBeDefined();
    expect(inviteWithoutRole!.role).toBeNull();
  });

  test('should announce a new invite to plugins', async () => {
    const { caller } = await initTest();
    const seen: unknown[] = [];

    const unregister = eventBus.register(
      'test-plugin',
      'invite:created',
      (payload) => {
        seen.push(payload);
      }
    );

    const invite = await caller.invites.add({ code: 'announced', roleId: 4 });

    await Bun.sleep(0);
    unregister();

    expect(seen).toEqual([
      { inviteId: invite.id, code: 'announced', creatorId: 1, roleId: 4 }
    ]);
  });

  test('should announce a deleted invite to plugins', async () => {
    const { caller } = await initTest();
    const seen: unknown[] = [];
    const invite = await caller.invites.add({ code: 'gone' });

    const unregister = eventBus.register(
      'test-plugin',
      'invite:deleted',
      (payload) => {
        seen.push(payload);
      }
    );

    await expect(caller.invites.delete({ inviteId: 999999 })).rejects.toThrow(
      'Invite not found'
    );
    await caller.invites.delete({ inviteId: invite.id });

    await Bun.sleep(0);
    unregister();

    expect(seen).toEqual([{ inviteId: invite.id, code: 'gone' }]);
  });

  // an invite hands its role to whoever registers with it, so attaching one is
  // held to the rules of assigning it
  describe('invite roles', () => {
    const GUEST_ROLE_ID = 3;
    const MODERATOR_ROLE_ID = 4;
    const MODERATOR_USER_ID = 5;

    const grant = (roleId: number, permission: Permission) =>
      tdb.insert(rolePermissions).values({
        roleId,
        permission,
        createdAt: Date.now()
      });

    test('should let the owner create an invite for the owner role', async () => {
      const { caller } = await initTest();

      const invite = await caller.invites.add({ roleId: OWNER_ROLE_ID });

      expect(invite.roleId).toBe(OWNER_ROLE_ID);
    });

    test('should refuse the owner role to anyone else who manages invites', async () => {
      await grant(MODERATOR_ROLE_ID, Permission.MANAGE_INVITES);

      const { caller } = await initTest(MODERATOR_USER_ID);

      await expect(
        caller.invites.add({ roleId: OWNER_ROLE_ID })
      ).rejects.toThrow(
        'Only users with the owner role can assign the owner role'
      );

      expect(await tdb.select().from(invites)).toHaveLength(0);
    });

    test('should refuse a role with permissions the creator lacks', async () => {
      await grant(MODERATOR_ROLE_ID, Permission.MANAGE_INVITES);
      await grant(GUEST_ROLE_ID, Permission.MANAGE_PLUGINS);

      const { caller } = await initTest(MODERATOR_USER_ID);

      await expect(
        caller.invites.add({ roleId: GUEST_ROLE_ID })
      ).rejects.toThrow(
        'You cannot create an invite for a role with permissions that you do not have.'
      );

      expect(await tdb.select().from(invites)).toHaveLength(0);
    });

    test('should allow a role whose permissions the creator holds', async () => {
      await grant(MODERATOR_ROLE_ID, Permission.MANAGE_INVITES);

      const { caller } = await initTest(MODERATOR_USER_ID);

      const invite = await caller.invites.add({ roleId: MODERATOR_ROLE_ID });

      expect(invite.roleId).toBe(MODERATOR_ROLE_ID);
    });
  });
});
