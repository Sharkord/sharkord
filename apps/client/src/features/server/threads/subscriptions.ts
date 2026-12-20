import { store } from '@/features/store';
import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import type { TThreadFollowUpdate } from '@sharkord/shared';
import { dispatchClientEvent } from '../plugins/client-events';
import { handleSubscriptionError } from '../subscription-error';
import { applyThreadFollowUpdate } from './actions';
import { isThreadFollowedSelector } from './selectors';

const subscribeToThreads = () => {
  const trpc = getTRPCClient();

  const onFollowUpdateSub = trpc.threads.onFollowUpdate.subscribe(undefined, {
    onData: (update: TThreadFollowUpdate) => {
      logDebug('[EVENTS] threads.onFollowUpdate', update);

      const { parentMessageId, channelId, thread } = update;

      const wasFollowed = isThreadFollowedSelector(
        store.getState(),
        parentMessageId
      );

      const isFollowed = thread !== null;

      applyThreadFollowUpdate(update);

      if (wasFollowed === isFollowed) return;

      dispatchClientEvent(
        isFollowed ? 'thread:followed' : 'thread:unfollowed',
        { parentMessageId, channelId }
      );
    },
    onError: handleSubscriptionError('onThreadFollowUpdate')
  });

  return () => {
    onFollowUpdateSub.unsubscribe();
  };
};

export { subscribeToThreads };
