import { ServerEvents } from '@sharkord/shared';
import { protectedProcedure } from '../../utils/trpc';

const onCallRingingRoute = protectedProcedure.subscription(async ({ ctx }) => {
  return ctx.pubsub.subscribeFor(ctx.userId, ServerEvents.CALL_RINGING);
});

const onCallAcceptedRoute = protectedProcedure.subscription(async ({ ctx }) => {
  return ctx.pubsub.subscribeFor(ctx.userId, ServerEvents.CALL_ACCEPTED);
});

const onCallDeclinedRoute = protectedProcedure.subscription(async ({ ctx }) => {
  return ctx.pubsub.subscribeFor(ctx.userId, ServerEvents.CALL_DECLINED);
});

const onCallCancelledRoute = protectedProcedure.subscription(
  async ({ ctx }) => {
    return ctx.pubsub.subscribeFor(ctx.userId, ServerEvents.CALL_CANCELLED);
  }
);

const onCallEndedRoute = protectedProcedure.subscription(async ({ ctx }) => {
  return ctx.pubsub.subscribeFor(ctx.userId, ServerEvents.CALL_ENDED);
});

export {
  onCallAcceptedRoute,
  onCallCancelledRoute,
  onCallDeclinedRoute,
  onCallEndedRoute,
  onCallRingingRoute
};
