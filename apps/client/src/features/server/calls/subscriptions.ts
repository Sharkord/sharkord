import { store } from '@/features/store';
import { logDebug } from '@/helpers/browser-logger';
import { i18n } from '@/i18n';
import { getTRPCClient } from '@/lib/trpc';
import type {
  TCall,
  TCallCancelReason,
  TCallEndReason,
  TCallType
} from '@sharkord/shared';
import { toast } from 'sonner';
import { serverSliceActions } from '../slice';
import { handleSubscriptionError } from '../subscription-error';
import { ownUserIdSelector } from '../users/selectors';

const subscribeToCalls = () => {
  const trpc = getTRPCClient();

  const onRingingSub = trpc.calls.onRinging.subscribe(undefined, {
    onData: (call: TCall) => {
      logDebug('[EVENTS] calls.onRinging', call);
      store.dispatch(serverSliceActions.addPendingCall(call));
    },
    onError: handleSubscriptionError('onCallRinging')
  });

  const onAcceptedSub = trpc.calls.onAccepted.subscribe(undefined, {
    onData: (payload: {
      channelId: number;
      userId: number;
      type: TCallType;
    }) => {
      logDebug('[EVENTS] calls.onAccepted', payload);

      const state = store.getState();
      const pendingCall = state.server.pendingCalls.find(
        (call) => call.channelId === payload.channelId
      );

      store.dispatch(serverSliceActions.removePendingCall(payload.channelId));

      if (pendingCall) {
        store.dispatch(
          serverSliceActions.setActiveCall({
            ...pendingCall,
            type: payload.type
          })
        );
      }
    },
    onError: handleSubscriptionError('onCallAccepted')
  });

  const onDeclinedSub = trpc.calls.onDeclined.subscribe(undefined, {
    onData: (payload: { channelId: number; userId: number }) => {
      logDebug('[EVENTS] calls.onDeclined', payload);

      const state = store.getState();
      const ownUserId = ownUserIdSelector(state);
      const pendingCall = state.server.pendingCalls.find(
        (call) => call.channelId === payload.channelId
      );

      store.dispatch(serverSliceActions.removePendingCall(payload.channelId));

      if (pendingCall?.callerId === ownUserId) {
        toast.info(i18n.t('common:callDeclined'));
      }
    },
    onError: handleSubscriptionError('onCallDeclined')
  });

  const onCancelledSub = trpc.calls.onCancelled.subscribe(undefined, {
    onData: (payload: {
      channelId: number;
      userId: number;
      reason: TCallCancelReason;
    }) => {
      logDebug('[EVENTS] calls.onCancelled', payload);

      const state = store.getState();
      const ownUserId = ownUserIdSelector(state);
      const pendingCall = state.server.pendingCalls.find(
        (call) => call.channelId === payload.channelId
      );

      store.dispatch(serverSliceActions.removePendingCall(payload.channelId));

      if (pendingCall?.callerId === ownUserId && payload.userId !== ownUserId) {
        if (payload.reason === 'timeout') {
          toast.info(i18n.t('common:callNoAnswer'));
        } else if (payload.reason === 'disconnected') {
          toast.info(i18n.t('common:callCancelled'));
        }
      }
    },
    onError: handleSubscriptionError('onCallCancelled')
  });

  const onEndedSub = trpc.calls.onEnded.subscribe(undefined, {
    onData: (payload: { channelId: number; reason: TCallEndReason }) => {
      logDebug('[EVENTS] calls.onEnded', payload);
      store.dispatch(serverSliceActions.removePendingCall(payload.channelId));
      store.dispatch(serverSliceActions.clearActiveCall(payload.channelId));
    },
    onError: handleSubscriptionError('onCallEnded')
  });

  return () => {
    onRingingSub.unsubscribe();
    onAcceptedSub.unsubscribe();
    onDeclinedSub.unsubscribe();
    onCancelledSub.unsubscribe();
    onEndedSub.unsubscribe();
  };
};

export { subscribeToCalls };
