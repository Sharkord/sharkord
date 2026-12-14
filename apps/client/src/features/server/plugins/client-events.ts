import type { TPluginClientEvents } from '@sharkord/shared';
import { createPluginHandlerRegistry } from './plugin-handler-registry';

const events = createPluginHandlerRegistry('client event');

const onClientEvent = events.on;

const dispatchClientEvent = <K extends keyof TPluginClientEvents>(
  event: K,
  data: TPluginClientEvents[K]
) => events.dispatch(event, data);

export { dispatchClientEvent, onClientEvent };
