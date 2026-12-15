import {
  OWNER_ROLE_ID,
  Permission,
  PluginCapabilityMode,
  PluginCapabilityType,
  type TPluginAccessPolicy,
  type TPluginPermissionDefinition
} from '@sharkord/shared';
import z from 'zod';
import { getCapabilityAccess } from '../db/queries/plugin-capabilities';
import { getUserRoleIds, userCan } from '../db/queries/roles';

const pluginPermissions = new Map<
  string,
  Map<string, TPluginPermissionDefinition>
>();

const definitionsSchema = z.array(
  z.object({
    key: z
      .string()
      .max(100)
      .regex(/^[a-zA-Z0-9_-]+$/),
    name: z.string().trim().min(1).max(100),
    description: z.string().max(500).optional(),
    defaultAccess: z.enum(['owner', 'everyone']).optional()
  })
);

const validatePolicy = (pluginId: string, policy: TPluginAccessPolicy) => {
  const definitions = pluginPermissions.get(pluginId);

  const { requiresPermission } = policy;

  if (
    typeof requiresPermission === 'string' &&
    !definitions?.has(requiresPermission)
  ) {
    throw new Error(
      `requiresPermission '${requiresPermission}' is not a registered plugin permission.`
    );
  }

  if (
    policy.requiresNativePermission !== undefined &&
    !Object.values(Permission).includes(policy.requiresNativePermission)
  ) {
    throw new Error('Invalid Sharkord permission.');
  }
};

const hasPluginPermission = async (
  pluginId: string,
  userId: number,
  key: string
) => {
  const definitions = pluginPermissions.get(pluginId);
  const definition = definitions?.get(key);

  if (!definition) return false;

  const access = await getCapabilityAccess(
    pluginId,
    PluginCapabilityType.PERMISSION,
    key
  );

  const isPublic = access
    ? access.mode === PluginCapabilityMode.PUBLIC
    : definition.defaultAccess === 'everyone';

  if (isPublic) return true;

  const roles = await getUserRoleIds(userId);

  return (
    roles.includes(OWNER_ROLE_ID) ||
    roles.some((id) => access?.roleIds.includes(id))
  );
};

const canInvoke = async (
  userId: number,
  pluginId: string,
  policy: TPluginAccessPolicy
) => {
  if (
    policy.requiresNativePermission &&
    !(await userCan(userId, policy.requiresNativePermission))
  ) {
    return false;
  }

  if (!policy.requiresPermission) return true;

  return hasPluginPermission(pluginId, userId, policy.requiresPermission);
};

const createPluginPermissions = (pluginId: string) => {
  const definitions = new Map<string, TPluginPermissionDefinition>();
  pluginPermissions.set(pluginId, definitions);

  const register = (input: TPluginPermissionDefinition[]) => {
    const parsed = definitionsSchema.parse(input);
    const keys = new Set(definitions.keys());

    for (const { key } of parsed) {
      if (keys.has(key)) {
        throw new Error(`Duplicate plugin permission '${key}'.`);
      }

      keys.add(key);
    }

    for (const definition of parsed) {
      definitions.set(definition.key, definition);
    }
  };

  const has = (userId: number, key: string) =>
    hasPluginPermission(pluginId, userId, key);

  const requiresPermission = async (userId: number, key: string) => {
    if (!(await has(userId, key))) {
      throw new Error('Missing plugin permission.');
    }
  };

  return { register, has, requiresPermission };
};

export {
  canInvoke,
  createPluginPermissions,
  hasPluginPermission,
  pluginPermissions,
  validatePolicy
};
