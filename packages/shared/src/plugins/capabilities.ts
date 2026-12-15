import type { Permission } from '../statics/permissions';

export enum PluginCapabilityType {
  COMMAND = 'command',
  ACTION = 'action',
  COMPONENT = 'component',
  PERMISSION = 'permission',
  NOTIFICATION = 'notification'
}

export const CONFIGURABLE_PLUGIN_CAPABILITIES = [
  PluginCapabilityType.PERMISSION,
  PluginCapabilityType.COMPONENT,
  PluginCapabilityType.NOTIFICATION
] as const;

export const PLUGIN_NOTIFICATIONS_CAPABILITY = 'notifications';

export enum PluginCapabilityMode {
  PUBLIC = 'public',
  RESTRICTED = 'restricted'
}

export type TPluginCapabilityAccess = {
  mode: PluginCapabilityMode;
  roleIds: number[];
};

export type TPluginCapability = TPluginCapabilityAccess & {
  type: (typeof CONFIGURABLE_PLUGIN_CAPABILITIES)[number];
  name: string;
  label?: string;
  description?: string;
  configured: boolean;
  requiresNativePermission?: Permission;
  defaultAccess: TPluginCapabilityAccess;
};

export type TPluginCapabilityAccessRule = {
  pluginId: string;
  type: PluginCapabilityType;
  name: string;
  public?: boolean;
  requiresNativePermission?: Permission;
  roleIds: number[];
};

/** a role grant scoped to the declaring plugin. keys must remain stable across upgrades */
export type TPluginPermissionDefinition = {
  key: string;
  name: string;
  description?: string;
  /** only owners have access by default */
  defaultAccess?: 'owner' | 'everyone';
};

/** access checks the host applies before invoking a plugin handler */
export type TPluginAccessPolicy = {
  /** a registered permission key. omitted or null means no plugin grant is needed */
  requiresPermission?: string | null;
  /** an additional Sharkord permission that plugin grants cannot override */
  requiresNativePermission?: Permission;
};
