import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { setPluginsLoading, updatePluginUi } from '@/features/app/actions';
import { useIsConnected, useIsReconnecting } from '@/features/server/hooks';
import { processPluginComponents } from '@/features/server/plugins/actions';
import { connectedSelector } from '@/features/server/selectors';
import { store } from '@/features/store';
import { getServerUrl } from '@/helpers/get-file-url';
import { PluginSlot } from '@sharkord/shared';
import { MEDIA_QUERY, useMediaQuery } from '@sharkord/ui';
import { memo, useCallback, useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ThemeProviderContext } from '../theme-provider/context';

const PluginsController = memo(() => {
  const connected = useIsConnected();
  const reconnecting = useIsReconnecting();
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { resolvedTheme } = useContext(ThemeProviderContext);
  const isMobile = !useMediaQuery(MEDIA_QUERY.md);

  useEffect(() => {
    updatePluginUi({ language, theme: resolvedTheme, isMobile });
  }, [language, resolvedTheme, isMobile]);

  const fetchPlugins = useCallback(async () => {
    try {
      const response = await fetch(`${getServerUrl()}/plugin-components`);

      if (!response.ok) {
        throw new Error(`Failed to fetch plugins: ${response.statusText}`);
      }

      const pluginIds = (await response.json()) as string[];
      const state = store.getState();

      if (!connectedSelector(state)) {
        await processPluginComponents(pluginIds);
      }
    } catch (error) {
      console.error('Error fetching plugins:', error);
    } finally {
      setPluginsLoading(false);
    }
  }, []);

  useEffect(() => {
    // we need to fetch plugins here before joining the server
    // because there might be slots that need to be rendered in the login screen
    // once you are connected the the data flow is through trpc and not through this controller
    fetchPlugins();
  }, [fetchPlugins]);

  if (!connected && !reconnecting) return null;

  return (
    <div hidden>
      <PluginSlotRenderer slotId={PluginSlot.BACKGROUND} />
    </div>
  );
});

export { PluginsController };
