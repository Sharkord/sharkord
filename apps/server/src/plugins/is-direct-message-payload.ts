import { isDirectMessageChannel } from '../db/queries/dms';

const isDirectMessagePayload = async (payload: unknown) => {
  if (typeof payload !== 'object' || payload === null) return false;

  if (!('channelId' in payload)) return false;

  if (typeof payload.channelId !== 'number') return false;

  return isDirectMessageChannel(payload.channelId);
};

export { isDirectMessagePayload };
