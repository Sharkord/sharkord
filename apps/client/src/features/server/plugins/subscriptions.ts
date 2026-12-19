import { store } from '@/features/store';
import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import { pluginNavigationSelector } from '../selectors';
import { handleSubscriptionError } from '../subscription-error';
import {
  processPluginComponents,
  sendPluginNotification,
  setPluginCapabilityAccess,
  setPluginCommands,
  setPluginsMetadata,
  showPluginEphemeralResponse
} from './actions';
import { dispatchClientEvent } from './client-events';
import { dispatchPluginPush } from './push-registry';

const subscribeToPlugins = () => {
  const trpc = getTRPCClient();

  const initialState = store.getState();
  let navigation = pluginNavigationSelector(initialState);

  const unsubscribeNavigation = store.subscribe(() => {
    const state = store.getState();
    const next = pluginNavigationSelector(state);

    if (navigation === next) return;

    navigation = next;

    dispatchClientEvent('navigation:changed', next);
  });

  const onCommandsChangeSub = trpc.plugins.onCommandsChange.subscribe(
    undefined,
    {
      onData: (data) => {
        logDebug('[EVENTS] plugins.onCommandsChange', { data });
        setPluginCommands(data);
      },
      onError: handleSubscriptionError('onCommandsChange')
    }
  );

  const onComponentsChangeSub = trpc.plugins.onComponentsChange.subscribe(
    undefined,
    {
      onData: async (data) => {
        logDebug('[EVENTS] plugins.onComponentsChange', { data });

        await processPluginComponents(data);
      },
      onError: handleSubscriptionError('onComponentsChange')
    }
  );

  const onCapabilityAccessChangeSub =
    trpc.plugins.onCapabilityAccessChange.subscribe(undefined, {
      onData: (data) => {
        logDebug('[EVENTS] plugins.onCapabilityAccessChange', { data });
        setPluginCapabilityAccess(data);
      },
      onError: handleSubscriptionError('onCapabilityAccessChange')
    });

  const onMetadataChangeSub = trpc.plugins.onMetadataChange.subscribe(
    undefined,
    {
      onData: (data) => {
        logDebug('[EVENTS] plugins.onMetadataChange', { data });
        setPluginsMetadata(data);
      },
      onError: handleSubscriptionError('onMetadataChange')
    }
  );

  const onPushSub = trpc.plugins.onPush.subscribe(undefined, {
    onData: ({ pluginId, data }) => {
      logDebug('[EVENTS] plugins.onPush', { pluginId });
      dispatchPluginPush(pluginId, data);
    },
    onError: handleSubscriptionError('onPush')
  });

  const onNotificationSub = trpc.plugins.onNotification.subscribe(undefined, {
    onData: ({ pluginId, notification }) => {
      logDebug('[EVENTS] plugins.onNotification', { pluginId });
      sendPluginNotification(pluginId, notification);
    },
    onError: handleSubscriptionError('onNotification')
  });

  const onEphemeralResponseSub = trpc.plugins.onEphemeralResponse.subscribe(
    undefined,
    {
      onData: (data) => {
        logDebug('[EVENTS] plugins.onEphemeralResponse', {
          pluginId: data.pluginId
        });
        showPluginEphemeralResponse(data);
      },
      onError: handleSubscriptionError('onEphemeralResponse')
    }
  );

  return () => {
    unsubscribeNavigation();
    onCapabilityAccessChangeSub.unsubscribe();
    onEphemeralResponseSub.unsubscribe();
    onPushSub.unsubscribe();
    onNotificationSub.unsubscribe();
    onCommandsChangeSub.unsubscribe();
    onComponentsChangeSub.unsubscribe();
    onMetadataChangeSub.unsubscribe();
  };
};

export { subscribeToPlugins };
