import { store } from '@/features/store';
import type { TPluginClientEvents } from '@sharkord/shared';
import { channelByIdSelector } from '../channels/selectors';
import { createPluginHandlerRegistry } from './plugin-handler-registry';

const events = createPluginHandlerRegistry('client event');

const onClientEvent = events.on;

const isDirectMessageEvent = (data: unknown) => {
  const { channelId } = data as { channelId?: unknown };

  if (typeof channelId !== 'number') return false;

  const state = store.getState();
  const channel = channelByIdSelector(state, channelId);

  return !!channel?.isDm;
};

const dispatchClientEvent = <K extends keyof TPluginClientEvents>(
  event: K,
  data: TPluginClientEvents[K]
) => {
  if (isDirectMessageEvent(data)) return;

  events.dispatch(event, data);
};

export { dispatchClientEvent, onClientEvent };
