import { setSelectedDmChannelId } from '@/features/app/actions';
import { store } from '@/features/store';
import { getTRPCClient } from '@/lib/trpc';
import type { TDirectMessageConversation } from '@sharkord/shared';
import { setDmsOpen } from '../actions';
import { serverSliceActions } from '../slice';

export const openDirectMessage = async (userId: number) => {
  const trpc = getTRPCClient();
  const { channelId } = await trpc.dms.open.mutate({ userId });

  setDmsOpen(true);
  setSelectedDmChannelId(channelId);

  return channelId;
};

export const openPluginDirectMessage = async (pluginId: string) => {
  const trpc = getTRPCClient();
  const { channelId } = await trpc.dms.openPlugin.mutate({ pluginId });

  setDmsOpen(true);
  setSelectedDmChannelId(channelId);

  return channelId;
};

export const upsertDirectMessage = (
  conversation: TDirectMessageConversation
) => {
  store.dispatch(serverSliceActions.upsertDirectMessage(conversation));
};

export const setDirectMessageActivity = (
  channelId: number,
  lastMessageAt: number
) => {
  store.dispatch(
    serverSliceActions.setDirectMessageActivity({ channelId, lastMessageAt })
  );
};
