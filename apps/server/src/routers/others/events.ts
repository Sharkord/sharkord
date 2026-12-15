import {
  getErrorMessage,
  ServerEvents,
  type TServerAlerts
} from '@sharkord/shared';
import { observable } from '@trpc/server/observable';
import { getServerAlerts } from '../../helpers/server-alerts';
import { logger } from '../../logger';
import { protectedProcedure } from '../../utils/trpc';

const onServerSettingsUpdateRoute = protectedProcedure.subscription(
  async ({ ctx }) => {
    return ctx.pubsub.subscribe(ServerEvents.SERVER_SETTINGS_UPDATE);
  }
);

const onServerAlertsChangeRoute = protectedProcedure.subscription(
  async ({ ctx }) =>
    observable<TServerAlerts>((observer) => {
      let pending = Promise.resolve();
      let closed = false;

      const emit = () => {
        pending = pending.then(async () => {
          try {
            const alerts = await getServerAlerts(ctx);

            if (!closed) {
              observer.next(alerts);
            }
          } catch (error) {
            logger.error(
              'Failed to compute server alerts: %s',
              getErrorMessage(error)
            );
          }
        });
      };

      const subscription = ctx.pubsub
        .subscribe(ServerEvents.SERVER_ALERTS_CHANGE)
        .subscribe({ next: emit });

      emit();

      return () => {
        closed = true;

        subscription.unsubscribe();
      };
    })
);

export { onServerAlertsChangeRoute, onServerSettingsUpdateRoute };
