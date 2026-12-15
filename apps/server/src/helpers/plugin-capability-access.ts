import {
  OWNER_ROLE_ID,
  PluginCapabilityMode,
  PluginCapabilityType,
  type Permission,
  type TJoinedRole,
  type TPluginCapabilityAccess,
  type TPluginCapabilityAccessRule
} from '@sharkord/shared';
import {
  getCapabilityAccess,
  getCapabilityRows
} from '../db/queries/plugin-capabilities';
import { getRoles, getUserRoleIds, userCan } from '../db/queries/roles';
import { pluginManager } from '../plugins';
import {
  canInvoke,
  hasPluginPermission,
  pluginPermissions
} from '../plugins/permissions';
import { invariant } from '../utils/invariant';
import type { Context } from '../utils/trpc';

const getDefaultCapabilityRoleIds = (
  roles: TJoinedRole[],
  requiresNativePermission: Permission
) => {
  const eligible = roles.filter(
    (role) =>
      role.id === OWNER_ROLE_ID ||
      role.permissions.includes(requiresNativePermission)
  );

  return eligible.map((role) => role.id);
};

const canUseResolvedCapability = async (
  userId: number,
  pluginId: string,
  type: PluginCapabilityType,
  name: string,
  access: TPluginCapabilityAccess | null
): Promise<boolean> => {
  if (!access) {
    const requires = pluginManager.getRequiredPermission(pluginId, type, name);

    return requires ? userCan(userId, requires) : true;
  }

  if (access.mode === PluginCapabilityMode.PUBLIC) return true;

  const roleIds = await getUserRoleIds(userId);

  if (
    type !== PluginCapabilityType.COMPONENT &&
    roleIds.includes(OWNER_ROLE_ID)
  ) {
    return true;
  }

  if (access.roleIds.length === 0 || roleIds.length === 0) return false;

  return roleIds.some((roleId) => access.roleIds.includes(roleId));
};

const canUseCapability = async (
  userId: number,
  pluginId: string,
  type: PluginCapabilityType,
  name: string
): Promise<boolean> => {
  if (type === PluginCapabilityType.PERMISSION) {
    return hasPluginPermission(pluginId, userId, name);
  }

  if (
    type === PluginCapabilityType.COMMAND ||
    type === PluginCapabilityType.ACTION
  ) {
    const policy = pluginManager.getOperation(pluginId, type, name);

    if (!policy) return false;

    return canInvoke(userId, pluginId, policy);
  }

  const access = await getCapabilityAccess(pluginId, type, name);

  return canUseResolvedCapability(userId, pluginId, type, name, access);
};

const getCapabilityAccessRules = async (): Promise<
  TPluginCapabilityAccessRule[]
> => {
  const [stored, roles] = await Promise.all([getCapabilityRows(), getRoles()]);

  const rules: TPluginCapabilityAccessRule[] = stored
    .filter(
      (row) =>
        row.type !== PluginCapabilityType.PERMISSION &&
        row.mode === PluginCapabilityMode.RESTRICTED
    )
    .map(({ pluginId, type, name, roleIds }) => ({
      pluginId,
      type,
      name,
      roleIds
    }));

  for (const [pluginId, slots] of pluginManager.getComponentRequirements()) {
    for (const [name, requires] of Object.entries(slots)) {
      if (!requires) continue;

      const type = PluginCapabilityType.COMPONENT;
      const isConfigured = stored.some(
        (row) =>
          row.pluginId === pluginId && row.type === type && row.name === name
      );

      if (isConfigured) continue;

      rules.push({
        pluginId,
        type,
        name,
        roleIds: getDefaultCapabilityRoleIds(roles, requires)
      });
    }
  }

  const grants = new Map<string, TPluginCapabilityAccessRule>();

  for (const [pluginId, definitions] of pluginPermissions) {
    for (const [name, definition] of definitions) {
      const type = PluginCapabilityType.PERMISSION;

      const row = stored.find(
        (entry) =>
          entry.pluginId === pluginId &&
          entry.type === type &&
          entry.name === name
      );

      const rule = {
        pluginId,
        name,
        type,
        public: row
          ? row.mode === PluginCapabilityMode.PUBLIC
          : definition.defaultAccess === 'everyone',
        roleIds: row?.roleIds ?? []
      };

      grants.set(`${pluginId}:${name}`, rule);
      rules.push(rule);
    }
  }

  for (const { type, entries } of pluginManager.getOperations()) {
    for (const [pluginId, operations] of entries) {
      for (const [name, policy] of operations) {
        const grant = grants.get(`${pluginId}:${policy.requiresPermission}`);

        rules.push({
          pluginId,
          type,
          name,
          public: !policy.requiresPermission || grant?.public === true,
          roleIds: grant?.roleIds ?? [],
          requiresNativePermission: policy.requiresNativePermission
        });
      }
    }
  }

  return rules;
};

const assertCanManageCapability = async (
  ctx: Context,
  pluginId: string,
  type: PluginCapabilityType,
  name: string
) => {
  if (type === PluginCapabilityType.PERMISSION) {
    const definitions = pluginPermissions.get(pluginId);

    invariant(definitions?.has(name), {
      code: 'NOT_FOUND',
      message: 'Unknown plugin permission.'
    });

    return;
  }

  const requires = pluginManager.getRequiredPermission(pluginId, type, name);

  if (!requires) return;

  invariant(await ctx.hasPermission(requires), {
    code: 'FORBIDDEN',
    message:
      'You cannot change access to something that needs a permission you do not have.'
  });
};

export {
  assertCanManageCapability,
  canUseCapability,
  getCapabilityAccessRules,
  getDefaultCapabilityRoleIds
};
