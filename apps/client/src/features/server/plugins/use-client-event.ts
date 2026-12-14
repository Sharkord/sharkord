import type { TPluginClientEvents } from '@sharkord/shared';
import { onClientEvent } from './client-events';
import type { TPluginHandler } from './plugin-handler-registry';
import { usePluginHandler } from './use-plugin-handler';

const useClientEvent = <K extends keyof TPluginClientEvents>(
  event: K,
  handler: (data: TPluginClientEvents[K]) => void
) => usePluginHandler(onClientEvent, handler as TPluginHandler, event);

export { useClientEvent };
