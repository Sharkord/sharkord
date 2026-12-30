import path from 'path';
import {
  getFileMessageChannelId,
  getFileNameById
} from '../../db/queries/files';
import { PUBLIC_PATH } from '../../helpers/paths';
import { canPluginSeeChannel } from './plugin-channel-access';

// an attachment of a direct message is as private as the message itself
const getPluginFilePath = async (
  pluginId: string,
  fileId: number
): Promise<string | undefined> => {
  const [file, channelId] = await Promise.all([
    getFileNameById(fileId),
    getFileMessageChannelId(fileId)
  ]);

  if (!file) return undefined;

  if (channelId !== undefined) {
    const visible = await canPluginSeeChannel(pluginId, channelId);

    if (!visible) return undefined;
  }

  if (file.expiresAt !== null && file.expiresAt <= Date.now()) return undefined;

  return path.join(PUBLIC_PATH, file.name);
};

export { getPluginFilePath };
