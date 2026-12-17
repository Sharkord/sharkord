import {
  useActivePluginPage,
  useCan,
  useHiddenPluginComponents
} from '@/features/server/hooks';
import { usePluginPage } from '@/features/server/plugins/hooks';
import {
  Permission,
  PLUGIN_PAGES_CAPABILITY,
  type TPluginPageParams
} from '@sharkord/shared';
import { memo } from 'react';
import { PluginComponentFrame } from '../plugin-slot-renderer/plugin-component-frame';

type TPluginPageRendererProps = {
  pluginId: string;
  pageId: string;
};

const NO_PARAMS: TPluginPageParams = {};

const PluginPageRenderer = memo(
  ({ pluginId, pageId }: TPluginPageRendererProps) => {
    const page = usePluginPage(pluginId, pageId);
    const hiddenComponents = useHiddenPluginComponents();
    const can = useCan();
    const activePluginPage = useActivePluginPage();

    const isHidden = hiddenComponents.includes(
      `${pluginId}:${PLUGIN_PAGES_CAPABILITY}`
    );

    if (!page || isHidden || !can(Permission.USE_PLUGINS)) return null;

    const { component: Component } = page;
    const params = activePluginPage?.params ?? NO_PARAMS;

    return (
      <PluginComponentFrame pluginId={pluginId} slotId={`page:${pageId}`}>
        <Component params={params} />
      </PluginComponentFrame>
    );
  }
);

export { PluginPageRenderer };
