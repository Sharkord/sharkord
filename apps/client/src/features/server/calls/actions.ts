import { store } from '@/features/store';
import { getTRPCClient } from '@/lib/trpc';
import type { TCallType } from '@sharkord/shared';
import { serverSliceActions } from '../slice';

export const startCall = async (channelId: number, type: TCallType) => {
  const trpc = getTRPCClient();
  const call = await trpc.calls.start.mutate({ channelId, type });

  // the event also carries this, dispatching right away keeps the outgoing call
  // modal from waiting on the round trip
  store.dispatch(serverSliceActions.addPendingCall(call));

  return call;
};

export const acceptCall = async (channelId: number) => {
  const trpc = getTRPCClient();

  return trpc.calls.accept.mutate({ channelId });
};

export const declineCall = async (channelId: number) => {
  const trpc = getTRPCClient();

  await trpc.calls.decline.mutate({ channelId });
};

export const cancelCall = async (channelId: number) => {
  const trpc = getTRPCClient();

  await trpc.calls.cancel.mutate({ channelId });
  store.dispatch(serverSliceActions.removePendingCall(channelId));
};

export const endCall = async (channelId: number) => {
  const trpc = getTRPCClient();

  await trpc.calls.end.mutate({ channelId });
};
