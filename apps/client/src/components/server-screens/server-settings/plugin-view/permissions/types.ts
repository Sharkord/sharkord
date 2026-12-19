import {
  PluginCapabilityType,
  type PluginCapabilityMode,
  type TPluginCapability
} from '@sharkord/shared';

export type TCapabilityAccessEntry = {
  mode: PluginCapabilityMode;
  roleIds: number[];
  configured: boolean; // false means the plugin's own default still applies and no row is stored
};

export type TCapabilityAccessMap = Record<string, TCapabilityAccessEntry>;

export const capabilityKey = (type: string, name: string) => `${type}:${name}`;

export const ownerAlwaysHasAccess = (type: PluginCapabilityType) =>
  type !== PluginCapabilityType.COMPONENT;

export const toEntry = (
  access: TPluginCapability['defaultAccess'],
  configured: boolean
): TCapabilityAccessEntry => ({
  mode: access.mode,
  roleIds: [...access.roleIds].sort((a, b) => a - b),
  configured
});
