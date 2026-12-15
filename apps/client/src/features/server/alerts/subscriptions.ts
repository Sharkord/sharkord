import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import type { TServerAlerts } from '@sharkord/shared';
import { handleSubscriptionError } from '../subscription-error';
import { setServerAlerts } from './actions';

const subscribeToAlerts = () => {
  const trpc = getTRPCClient();

  const onAlertsChangeSub = trpc.others.onServerAlertsChange.subscribe(
    undefined,
    {
      onData: (alerts: TServerAlerts) => {
        logDebug('[EVENTS] others.onServerAlertsChange', alerts);
        setServerAlerts(alerts);
      },
      onError: handleSubscriptionError('onServerAlertsChange')
    }
  );

  return () => {
    onAlertsChangeSub.unsubscribe();
  };
};

export { subscribeToAlerts };
