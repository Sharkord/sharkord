import { useSelector } from 'react-redux';
import type { IRootState } from '../../store';
import { usePluginId } from './plugin-id-context';
import { pluginPublicSettingsByIdSelector } from './selectors';

const usePluginSettings = () => {
  const pluginId = usePluginId();

  return useSelector((state: IRootState) =>
    pluginPublicSettingsByIdSelector(state, pluginId)
  );
};

export { usePluginSettings };
