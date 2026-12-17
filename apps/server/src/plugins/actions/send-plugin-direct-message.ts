import type { TPluginMessageSendOptions } from '@sharkord/plugin-sdk';
import { getOrCreatePluginDirectMessage } from '../../helpers/plugin-direct-messages';
import { assertPluginCanMessageUser } from './assert-plugin-can-message-user';
import { createPluginMessage } from './create-plugin-message';

const sendPluginDirectMessage = async (
  pluginId: string,
  userId: number,
  content: string,
  options: TPluginMessageSendOptions = {}
): Promise<{ channelId: number; messageId: number }> => {
  await assertPluginCanMessageUser(pluginId, userId);

  const channelId = await getOrCreatePluginDirectMessage(
    userId,
    pluginId,
    false
  );

  const { messageId } = await createPluginMessage({
    ...options,
    pluginId,
    channelId,
    content
  });

  return { channelId, messageId };
};

export { sendPluginDirectMessage };
