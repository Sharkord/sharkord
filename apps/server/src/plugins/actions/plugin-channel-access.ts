import {
  getDirectMessagePluginId,
  isDirectMessageChannel
} from '../../db/queries/dms';
import { loadMessage } from '../../helpers/load-message-for-write';
import { invariant } from '../../utils/invariant';

const canPluginSeeChannel = async (pluginId: string, channelId: number) => {
  const [isDm, dmPluginId] = await Promise.all([
    isDirectMessageChannel(channelId),
    getDirectMessagePluginId(channelId)
  ]);

  return !isDm || dmPluginId === pluginId;
};

const loadPluginVisibleMessage = async (
  pluginId: string,
  messageId: number
) => {
  const message = await loadMessage(messageId);
  const visible = await canPluginSeeChannel(pluginId, message.channelId);

  invariant(visible, {
    code: 'NOT_FOUND',
    message: 'Message not found'
  });

  return message;
};

export { canPluginSeeChannel, loadPluginVisibleMessage };
