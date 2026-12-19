import { store } from '@/features/store';
import { useMemo } from 'react';
import { canUsePluginUiSelector } from '../selectors';
import { usePluginId } from './plugin-id-context';
import { createPluginToast } from './plugin-toast';

const usePluginToast = () => {
  const pluginId = usePluginId();

  return useMemo(() => {
    const canUse = () => {
      if (!pluginId) return false;

      const state = store.getState();

      return canUsePluginUiSelector(state, pluginId);
    };

    return createPluginToast(pluginId, canUse);
  }, [pluginId]);
};

export { usePluginToast };
