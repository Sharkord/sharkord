import { setMessagePinned } from '../../helpers/message-pin';
import { loadPluginVisibleMessage } from './plugin-channel-access';

const PLUGIN_ACTOR = null;

const setPluginMessagePinned = async (
  pluginId: string,
  messageId: number,
  pinned: boolean
) => {
  const message = await loadPluginVisibleMessage(pluginId, messageId);

  await setMessagePinned(message, pinned, PLUGIN_ACTOR);
};

export { setPluginMessagePinned };
