import {
  Permission,
  type TPluginAccessPolicy,
  type TPluginPermissionDefinition
} from '@sharkord/shared';
import z from 'zod';

const zPermissionDefinitions = z.array(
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

class PluginPermissionRegistry {
  private definitions = new Map<
    string,
    Map<string, TPluginPermissionDefinition>
  >();

  public register = (
    pluginId: string,
    input: TPluginPermissionDefinition[]
  ) => {
    const parsed = zPermissionDefinitions.parse(input);
    const definitions = this.definitions.get(pluginId) ?? new Map();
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

    this.definitions.set(pluginId, definitions);
  };

  public get = (pluginId: string, key: string) => {
    const definitions = this.definitions.get(pluginId);

    return definitions?.get(key);
  };

  public list = (pluginId: string): TPluginPermissionDefinition[] => {
    const definitions = this.definitions.get(pluginId);

    return Array.from(definitions?.values() ?? []);
  };

  public getByPlugin = (): ReadonlyMap<
    string,
    ReadonlyMap<string, TPluginPermissionDefinition>
  > => this.definitions;

  public validatePolicy = (pluginId: string, policy: TPluginAccessPolicy) => {
    const { requiresPermission, requiresNativePermission } = policy;

    if (
      requiresPermission != null &&
      (typeof requiresPermission !== 'string' ||
        !this.get(pluginId, requiresPermission))
    ) {
      throw new Error(
        `requiresPermission '${requiresPermission}' is not a registered plugin permission.`
      );
    }

    if (
      requiresNativePermission !== undefined &&
      !Object.values(Permission).includes(requiresNativePermission)
    ) {
      throw new Error('Invalid Sharkord permission.');
    }
  };

  public unload = (pluginId: string) => {
    this.definitions.delete(pluginId);
  };
}

export { PluginPermissionRegistry };
