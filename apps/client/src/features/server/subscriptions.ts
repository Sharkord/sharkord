import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import { type TPublicServerSettings } from '@sharkord/shared';
import { refreshServerBranding } from '../app/actions';
import { setPublicServerSettings } from './actions';
import { subscribeToAlerts } from './alerts/subscriptions';
import { subscribeToCalls } from './calls/subscriptions';
import { subscribeToCategories } from './categories/subscriptions';
import { subscribeToChannels } from './channels/subscriptions';
import { subscribeToDirectMessages } from './dms/subscriptions';
import { subscribeToEmojis } from './emojis/subscriptions';
import { subscribeToMessages } from './messages/subscriptions';
import { subscribeToPlugins } from './plugins/subscriptions';
import { subscribeToRoles } from './roles/subscriptions';
import { subscribeToThreads } from './threads/subscriptions';
import { subscribeToUsers } from './users/subscriptions';
import { subscribeToVoice } from './voice/subscriptions';

const subscribeToServer = () => {
  const trpc = getTRPCClient();

  const onSettingsUpdateSub = trpc.others.onServerSettingsUpdate.subscribe(
    undefined,
    {
      onData: (settings: TPublicServerSettings) => {
        logDebug('[EVENTS] others.onServerSettingsUpdate', { settings });
        setPublicServerSettings(settings);
        refreshServerBranding();
      },
      onError: (err) =>
        console.error('onSettingsUpdate subscription error:', err)
    }
  );

  return () => {
    onSettingsUpdateSub.unsubscribe();
  };
};

const initSubscriptions = () => {
  const subscriptors = [
    subscribeToCalls,
    subscribeToChannels,
    subscribeToDirectMessages,
    subscribeToServer,
    subscribeToEmojis,
    subscribeToRoles,
    subscribeToUsers,
    subscribeToMessages,
    subscribeToThreads,
    subscribeToVoice,
    subscribeToCategories,
    subscribeToPlugins,
    subscribeToAlerts
  ];

  const unsubscribes = subscriptors.map((subscriptor) => subscriptor());

  return () => {
    unsubscribes.forEach((unsubscribe) => unsubscribe());
  };
};

export { initSubscriptions };
