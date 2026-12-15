import {
  Permission,
  PLUGIN_NOTIFICATIONS_CAPABILITY,
  PluginCapabilityMode,
  PluginCapabilityType,
  type TPluginCapability,
  zPluginId
} from '@sharkord/shared';
import z from 'zod';
import { getPluginCapabilityAccess } from '../../db/queries/plugin-capabilities';
import { getRoles } from '../../db/queries/roles';
import { getDefaultCapabilityRoleIds } from '../../helpers/plugin-capability-access';
import { pluginManager } from '../../plugins';
import { pluginPermissions } from '../../plugins/permissions';
import { protectedProcedure } from '../../utils/trpc';

const getCapabilitiesRoute = protectedProcedure
  .input(z.object({ pluginId: zPluginId }))
  .query(async ({ ctx, input }) => {
    await ctx.needsPermission(Permission.MANAGE_PLUGIN_PERMISSIONS);

    const [{ modes, grants }, roles] = await Promise.all([
      getPluginCapabilityAccess(input.pluginId),
      getRoles()
    ]);

    const resolve = (
      type: TPluginCapability['type'],
      name: string,
      description?: string,
      ownerOnly = false
    ): TPluginCapability => {
      const requiresNativePermission = pluginManager.getRequiredPermission(
        input.pluginId,
        type,
        name
      );

      const defaultAccess = {
        mode:
          requiresNativePermission || ownerOnly
            ? PluginCapabilityMode.RESTRICTED
            : PluginCapabilityMode.PUBLIC,
        roleIds: requiresNativePermission
          ? getDefaultCapabilityRoleIds(roles, requiresNativePermission)
          : []
      };

      const stored = modes.find(
        (row) => row.type === type && row.name === name
      );

      if (!stored) {
        return {
          type,
          name,
          description,
          configured: false,
          requiresNativePermission,
          defaultAccess,
          ...defaultAccess
        };
      }

      return {
        type,
        name,
        description,
        configured: true,
        requiresNativePermission,
        defaultAccess,
        mode: stored.mode,
        roleIds: grants
          .filter((grant) => grant.type === type && grant.name === name)
          .map((grant) => grant.roleId)
      };
    };

    const definitions = pluginPermissions.get(input.pluginId);
    const permissions = Array.from(definitions?.values() ?? []).map(
      (definition) => ({
        ...resolve(
          PluginCapabilityType.PERMISSION,
          definition.key,
          definition.description,
          definition.defaultAccess !== 'everyone'
        ),
        label: definition.name
      })
    );

    // a slot is known here when it was configured or declared. one that is
    // neither exists only in the client bundle, so the tab merges those in
    const requirements = pluginManager.getComponentRequirements();
    const declaredSlots = Object.keys(requirements.get(input.pluginId) ?? {});

    const componentNames = new Set([
      ...modes
        .filter((row) => row.type === PluginCapabilityType.COMPONENT)
        .map((row) => row.name),
      ...declaredSlots
    ]);

    const components = Array.from(componentNames).map((name) =>
      resolve(PluginCapabilityType.COMPONENT, name)
    );

    const notifications = resolve(
      PluginCapabilityType.NOTIFICATION,
      PLUGIN_NOTIFICATIONS_CAPABILITY
    );

    return {
      capabilities: [...permissions, ...components, notifications]
    };
  });

export { getCapabilitiesRoute };
