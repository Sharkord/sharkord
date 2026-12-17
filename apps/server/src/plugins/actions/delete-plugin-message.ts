import { pluginManager } from '..';
import { deleteMessage } from '../../db/mutations/messages';
import { invariant } from '../../utils/invariant';
import { loadPluginVisibleMessage } from './plugin-channel-access';

type TDeletePluginMessageOptions = {
  pluginId: string;
  messageId: number;
};

const deletePluginMessage = async (
  options: TDeletePluginMessageOptions
): Promise<void> => {
  const { pluginId, messageId } = options;

  invariant(pluginManager.isEnabled(pluginId), {
    code: 'FORBIDDEN',
    message: 'Plugin is not enabled.'
  });

  const { channelId, parentMessageId } = await loadPluginVisibleMessage(
    pluginId,
    messageId
  );

  await deleteMessage({ id: messageId, channelId, parentMessageId });
};

export { deletePluginMessage };
