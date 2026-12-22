import type { IRootState } from '@/features/store';
import type { PluginSlot } from '@sharkord/shared';
import { useSelector } from 'react-redux';
import {
  commandsSelector,
  flatCommandsSelector,
  pluginComponentsBySlotSelector,
  pluginMessageComponentSelector,
  pluginMetadataByIdSelector,
  pluginNamesSelector,
  pluginPageSelector,
  pluginSlotIdsSelector,
  pluginStreamComponentSelector,
  pluginTabsByIdSelector
} from './selectors';

export const usePluginCommands = () => useSelector(commandsSelector);

export const usePluginMessageComponent = (pluginId: string, name: string) =>
  useSelector((state: IRootState) =>
    pluginMessageComponentSelector(state, pluginId, name)
  );

export const usePluginStreamComponent = (pluginId: string, name: string) =>
  useSelector((state: IRootState) =>
    pluginStreamComponentSelector(state, pluginId, name)
  );

export const useFlatPluginCommands = () => useSelector(flatCommandsSelector);

export const usePluginComponentsBySlot = (slotId: PluginSlot) =>
  useSelector((state: IRootState) =>
    pluginComponentsBySlotSelector(state, slotId)
  );

export const usePluginNames = () => useSelector(pluginNamesSelector);

export const usePluginMetadata = (pluginId: string | null | undefined) =>
  useSelector((state: IRootState) =>
    pluginId ? pluginMetadataByIdSelector(state, pluginId) : undefined
  );

export const usePluginSlotIds = (pluginId: string) =>
  useSelector((state: IRootState) => pluginSlotIdsSelector(state, pluginId));

export const usePluginTabs = (pluginId: string) =>
  useSelector((state: IRootState) => pluginTabsByIdSelector(state, pluginId));

export const usePluginPage = (pluginId: string, pageId: string) =>
  useSelector((state: IRootState) =>
    pluginPageSelector(state, pluginId, pageId)
  );
