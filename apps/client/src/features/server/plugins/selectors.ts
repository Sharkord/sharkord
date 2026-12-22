import type { IRootState } from '@/features/store';
import { createSelector } from '@reduxjs/toolkit';
import {
  isPluginMenuSlot,
  PLUGIN_PAGES_CAPABILITY,
  PluginSlot,
  type TPluginReactComponent,
  type TPluginTab
} from '@sharkord/shared';
import { createCachedSelector } from 're-reselect';

// stable empty value, so a plugin with no tabs does not re-render its view on
// every unrelated dispatch
const DEFAULT_TABS: TPluginTab[] = [];
const DEFAULT_SETTINGS: Record<string, unknown> = {};

export const pluginMessageComponentsSelector = (state: IRootState) =>
  state.server.pluginMessageComponents;

export const pluginMessageComponentSelector = createCachedSelector(
  pluginMessageComponentsSelector,
  (_: IRootState, pluginId: string) => pluginId,
  (_: IRootState, _pluginId: string, name: string) => name,
  (messageComponents, pluginId, name) => messageComponents[pluginId]?.[name]
)((_state, pluginId, name) => `${pluginId}:${name}`);

export const pluginStreamComponentsSelector = (state: IRootState) =>
  state.server.pluginStreamComponents;

export const pluginStreamComponentSelector = createCachedSelector(
  pluginStreamComponentsSelector,
  (_: IRootState, pluginId: string) => pluginId,
  (_: IRootState, _pluginId: string, name: string) => name,
  (streamComponents, pluginId, name) => streamComponents[pluginId]?.[name]
)((_state, pluginId, name) => `${pluginId}:${name}`);

export const pluginsMetadataSelector = (state: IRootState) =>
  state.server.pluginsMetadata;

export const pluginMetadataByIdSelector = createCachedSelector(
  pluginsMetadataSelector,
  (_: IRootState, pluginId: string | null) => pluginId,
  (pluginsMetadata, pluginId) =>
    pluginsMetadata.find((metadata) => metadata.pluginId === pluginId)
)((_state, pluginId) => pluginId);

export const pluginNamesSelector = createSelector(
  [pluginsMetadataSelector],
  (pluginsMetadata) => {
    const map: Record<string, string> = {};

    pluginsMetadata.forEach((metadata) => {
      map[metadata.pluginId] = metadata.name;
    });

    return map;
  }
);

export const pluginPublicSettingsByIdSelector = createCachedSelector(
  pluginMetadataByIdSelector,
  (metadata) => metadata?.settings ?? DEFAULT_SETTINGS
)((_state, pluginId) => pluginId);

export const pluginVersionByIdSelector = createCachedSelector(
  pluginMetadataByIdSelector,
  (metadata) => metadata?.version
)((_state, pluginId) => pluginId);

export const commandsSelector = (state: IRootState) =>
  state.server.pluginCommands;

export const pluginComponentsSelector = (state: IRootState) =>
  state.server.pluginComponents;

export const flatCommandsSelector = createSelector(
  [commandsSelector],
  (commandsMap) => {
    return Object.values(commandsMap).flat();
  }
);

export const pluginComponentsBySlotSelector = createCachedSelector(
  pluginComponentsSelector,
  (_: IRootState, slotId: PluginSlot) => slotId,
  (pluginComponents, slotId) => {
    const componentsBySlot: Record<string, TPluginReactComponent[]> = {};

    for (const pluginId in pluginComponents) {
      const slots = pluginComponents[pluginId];

      if (
        slotId !== PluginSlot.LINK_PREVIEW &&
        slotId !== PluginSlot.MESSAGE_RENDERER &&
        !isPluginMenuSlot(slotId) &&
        slots?.[slotId]
      ) {
        componentsBySlot[pluginId] = slots[slotId] as TPluginReactComponent[];
      }
    }

    return componentsBySlot;
  }
)((_state, slotId) => slotId);

export const pluginTabsSelector = (state: IRootState) =>
  state.server.pluginTabs;

export const pluginPagesSelector = (state: IRootState) =>
  state.server.pluginPages;

export const pluginPageSelector = createCachedSelector(
  pluginPagesSelector,
  (_: IRootState, pluginId: string) => pluginId,
  (_: IRootState, _pluginId: string, pageId: string) => pageId,
  (pluginPages, pluginId, pageId) =>
    pluginPages[pluginId]?.find((page) => page.id === pageId)
)((_state, pluginId, pageId) => `${pluginId}:${pageId}`);

export const pluginTabsByIdSelector = createCachedSelector(
  pluginTabsSelector,
  (_: IRootState, pluginId: string) => pluginId,
  (pluginTabs, pluginId) => pluginTabs[pluginId] ?? DEFAULT_TABS
)((_state, pluginId) => pluginId);

const DEFAULT_SLOT_IDS: string[] = [];

export const pluginSlotIdsSelector = createCachedSelector(
  pluginComponentsSelector,
  pluginPagesSelector,
  (_: IRootState, pluginId: string) => pluginId,
  (pluginComponents, pluginPages, pluginId) => {
    const slots = Object.keys(pluginComponents[pluginId] ?? {});

    const hasPages = (pluginPages[pluginId]?.length ?? 0) > 0;

    if (hasPages && !slots.includes(PLUGIN_PAGES_CAPABILITY)) {
      slots.push(PLUGIN_PAGES_CAPABILITY);
    }

    return slots.length > 0 ? slots : DEFAULT_SLOT_IDS;
  }
)((_state, pluginId) => pluginId);
