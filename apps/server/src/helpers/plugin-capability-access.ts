import {
  OWNER_ROLE_ID,
  PluginCapabilityMode,
  PluginCapabilityType,
  type Permission,
  type TJoinedRole,
  type TPluginAccessPolicy,
  type TPluginCapabilityAccess,
  type TPluginCapabilityAccessRule
} from '@sharkord/shared';
import {
  getCapabilityAccess,
  getCapabilityRows
} from '../db/queries/plugin-capabilities';
import {
  getRoleIdsByUserIds,
  getRoles,
  getUserRoleIds,
  userCan
} from '../db/queries/roles';
import { pluginManager } from '../plugins';
import { invariant } from '../utils/invariant';
import type { Context } from '../utils/trpc';

type TCapabilityDefaults = {
  requiresNativePermission?: Permission;
  ownerOnly: boolean;
};

const getCapabilityDefaults = (
  pluginId: string,
  type: PluginCapabilityType,
  name: string
): TCapabilityDefaults => {
  if (type === PluginCapabilityType.PERMISSION) {
    const definition = pluginManager.getPermission(pluginId, name);

    return { ownerOnly: definition?.defaultAccess !== 'everyone' };
  }

  if (type === PluginCapabilityType.COMPONENT) {
    return {
      requiresNativePermission: pluginManager.getComponentRequirement(
        pluginId,
        name
      ),
      ownerOnly: false
    };
  }

  return { ownerOnly: false };
};

const getDefaultCapabilityAccess = (
  roles: TJoinedRole[],
  { requiresNativePermission, ownerOnly }: TCapabilityDefaults
): TPluginCapabilityAccess => {
  if (requiresNativePermission) {
    const eligible = roles.filter(
      (role) =>
        role.id === OWNER_ROLE_ID ||
        role.permissions.includes(requiresNativePermission)
    );

    return {
      mode: PluginCapabilityMode.RESTRICTED,
      roleIds: eligible.map((role) => role.id)
    };
  }

  return {
    mode: ownerOnly
      ? PluginCapabilityMode.RESTRICTED
      : PluginCapabilityMode.PUBLIC,
    roleIds: []
  };
};

const isCapabilityGranted = (
  type: PluginCapabilityType,
  access: TPluginCapabilityAccess,
  userRoleIds: number[]
) => {
  if (access.mode === PluginCapabilityMode.PUBLIC) return true;

  if (
    type !== PluginCapabilityType.COMPONENT &&
    userRoleIds.includes(OWNER_ROLE_ID)
  ) {
    return true;
  }

  return userRoleIds.some((roleId) => access.roleIds.includes(roleId));
};

const resolveCapabilityAccess = async (
  pluginId: string,
  type: PluginCapabilityType,
  name: string
) => {
  const stored = await getCapabilityAccess(pluginId, type, name);

  if (stored) return stored;

  const defaults = getCapabilityDefaults(pluginId, type, name);

  const roles = defaults.requiresNativePermission ? await getRoles() : [];

  return getDefaultCapabilityAccess(roles, defaults);
};

const canUseCapability = async (
  userId: number,
  pluginId: string,
  type: PluginCapabilityType,
  name: string
): Promise<boolean> => {
  if (
    type === PluginCapabilityType.COMMAND ||
    type === PluginCapabilityType.ACTION
  ) {
    const policy = pluginManager.getOperation(pluginId, type, name);

    if (!policy) return false;

    return canInvoke(userId, pluginId, policy);
  }

  // an undeclared key would otherwise fall back to a public default
  if (
    type === PluginCapabilityType.PERMISSION &&
    !pluginManager.getPermission(pluginId, name)
  ) {
    return false;
  }

  const [access, userRoleIds] = await Promise.all([
    resolveCapabilityAccess(pluginId, type, name),
    getUserRoleIds(userId)
  ]);

  return isCapabilityGranted(type, access, userRoleIds);
};

const getUserIdsWithPluginPermission = async (
  userIds: number[],
  pluginId: string,
  name: string
): Promise<number[]> => {
  invariant(pluginManager.getPermission(pluginId, name), {
    code: 'BAD_REQUEST',
    message: `Permission '${name}' is not registered.`
  });

  if (userIds.length === 0) return [];

  const [access, roleIdsByUserId] = await Promise.all([
    resolveCapabilityAccess(pluginId, PluginCapabilityType.PERMISSION, name),
    getRoleIdsByUserIds(userIds)
  ]);

  return userIds.filter((userId) =>
    isCapabilityGranted(
      PluginCapabilityType.PERMISSION,
      access,
      roleIdsByUserId.get(userId) ?? []
    )
  );
};

const canInvoke = async (
  userId: number,
  pluginId: string,
  policy: TPluginAccessPolicy
) => {
  const { requiresPermission, requiresNativePermission } = policy;

  if (
    requiresNativePermission &&
    !(await userCan(userId, requiresNativePermission))
  ) {
    return false;
  }

  if (!requiresPermission) return true;

  return canUseCapability(
    userId,
    pluginId,
    PluginCapabilityType.PERMISSION,
    requiresPermission
  );
};

const getCapabilityAccessRules = async (): Promise<
  TPluginCapabilityAccessRule[]
> => {
  const [stored, roles] = await Promise.all([getCapabilityRows(), getRoles()]);

  const rules: TPluginCapabilityAccessRule[] = [];

  const resolve = (
    pluginId: string,
    type: PluginCapabilityType,
    name: string
  ) => {
    const row = stored.find(
      (entry) =>
        entry.pluginId === pluginId &&
        entry.type === type &&
        entry.name === name
    );

    const access =
      row ??
      getDefaultCapabilityAccess(
        roles,
        getCapabilityDefaults(pluginId, type, name)
      );

    const rule = {
      pluginId,
      type,
      name,
      public: access.mode === PluginCapabilityMode.PUBLIC,
      roleIds: access.roleIds
    };

    rules.push(rule);

    return rule;
  };

  const targets = new Map<string, [string, PluginCapabilityType, string]>();

  const addTarget = (
    pluginId: string,
    type: PluginCapabilityType,
    name: string
  ) => {
    targets.set(`${pluginId}:${type}:${name}`, [pluginId, type, name]);
  };

  for (const row of stored) {
    if (row.type === PluginCapabilityType.PERMISSION) continue;

    addTarget(row.pluginId, row.type, row.name);
  }

  for (const [pluginId, slots] of pluginManager.getComponentRequirements()) {
    for (const name of Object.keys(slots)) {
      addTarget(pluginId, PluginCapabilityType.COMPONENT, name);
    }
  }

  for (const [pluginId, type, name] of targets.values()) {
    resolve(pluginId, type, name);
  }

  const grants = new Map<string, TPluginCapabilityAccessRule>();

  for (const [
    pluginId,
    definitions
  ] of pluginManager.getPermissionsByPlugin()) {
    for (const key of definitions.keys()) {
      grants.set(
        `${pluginId}:${key}`,
        resolve(pluginId, PluginCapabilityType.PERMISSION, key)
      );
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
    invariant(pluginManager.getPermission(pluginId, name), {
      code: 'NOT_FOUND',
      message: 'Unknown plugin permission.'
    });

    return;
  }

  if (type !== PluginCapabilityType.COMPONENT) return;

  const requires = pluginManager.getComponentRequirement(pluginId, name);

  if (!requires) return;

  invariant(await ctx.hasPermission(requires), {
    code: 'FORBIDDEN',
    message:
      'You cannot change access to something that needs a permission you do not have.'
  });
};

export {
  assertCanManageCapability,
  canInvoke,
  canUseCapability,
  getCapabilityAccessRules,
  getCapabilityDefaults,
  getDefaultCapabilityAccess,
  getUserIdsWithPluginPermission
};
