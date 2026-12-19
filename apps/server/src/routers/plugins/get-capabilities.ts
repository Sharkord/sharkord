import {
  Permission,
  PLUGIN_NOTIFICATIONS_CAPABILITY,
  PluginCapabilityType,
  type TPluginCapability,
  zPluginId
} from '@sharkord/shared';
import z from 'zod';
import { getPluginCapabilityAccess } from '../../db/queries/plugin-capabilities';
import { getRoles } from '../../db/queries/roles';
import {
  getCapabilityDefaults,
  getDefaultCapabilityAccess
} from '../../helpers/plugin-capability-access';
import { pluginManager } from '../../plugins';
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
      details: Pick<TPluginCapability, 'label' | 'description'> = {}
    ): TPluginCapability => {
      const defaults = getCapabilityDefaults(input.pluginId, type, name);
      const defaultAccess = getDefaultCapabilityAccess(roles, defaults);

      const stored = modes.find(
        (row) => row.type === type && row.name === name
      );

      let access = defaultAccess;

      if (stored) {
        access = {
          mode: stored.mode,
          roleIds: grants
            .filter((grant) => grant.type === type && grant.name === name)
            .map((grant) => grant.roleId)
        };
      }

      return {
        type,
        name,
        ...details,
        configured: !!stored,
        requiresNativePermission: defaults.requiresNativePermission,
        defaultAccess,
        ...access
      };
    };

    const definitions = pluginManager.getPermissions(input.pluginId);

    const permissions = definitions.map(({ key, name, description }) =>
      resolve(PluginCapabilityType.PERMISSION, key, {
        label: name,
        description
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
