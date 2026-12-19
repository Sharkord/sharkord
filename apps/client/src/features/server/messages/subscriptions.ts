import { store } from '@/features/store';
import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import type { TJoinedMessage, TThreadSummary } from '@sharkord/shared';
import { getConversationKey, getMessageConversation } from '../helpers';
import { getReactionChanges } from '../plugins/client-event-changes';
import { dispatchClientEvent } from '../plugins/client-events';
import { handleSubscriptionError } from '../subscription-error';
import {
  addMessages,
  addTypingUser,
  deleteMessage,
  updateMessage,
  updateThreadSummary
} from './actions';
import { messageByIdSelector } from './selectors';

const subscribeToMessages = () => {
  const trpc = getTRPCClient();

  const onMessageSub = trpc.messages.onNew.subscribe(undefined, {
    onData: (message: TJoinedMessage) => {
      logDebug('[EVENTS] messages.onNew', { message });
      addMessages(getMessageConversation(message), [message], true);
      dispatchClientEvent('message:created', message);
    },
    onError: handleSubscriptionError('onMessage')
  });

  const onMessageUpdateSub = trpc.messages.onUpdate.subscribe(undefined, {
    onData: (message: TJoinedMessage) => {
      logDebug('[EVENTS] messages.onUpdate', { message });

      const conversationKey = getConversationKey(
        getMessageConversation(message)
      );

      const previous = messageByIdSelector(
        store.getState(),
        conversationKey,
        message.id
      );

      updateMessage(message);
      dispatchClientEvent('message:updated', message);

      if (!previous) return;

      const { id: messageId, channelId } = message;

      if (!!previous.pinned !== !!message.pinned) {
        dispatchClientEvent(
          message.pinned ? 'message:pinned' : 'message:unpinned',
          { messageId, channelId }
        );
      }

      const { added, removed } = getReactionChanges(
        message,
        previous.reactions,
        message.reactions
      );

      added.forEach((reaction) => {
        dispatchClientEvent('reaction:added', reaction);
      });

      removed.forEach((reaction) => {
        dispatchClientEvent('reaction:removed', reaction);
      });
    },
    onError: handleSubscriptionError('onMessageUpdate')
  });

  const onMessageDeleteSub = trpc.messages.onDelete.subscribe(undefined, {
    onData: ({ messageId, channelId, parentMessageId }) => {
      logDebug('[EVENTS] messages.onDelete', {
        messageId,
        channelId,
        parentMessageId
      });
      deleteMessage(
        getMessageConversation({ channelId, parentMessageId }),
        messageId
      );
      dispatchClientEvent('message:deleted', {
        messageId,
        channelId,
        parentMessageId
      });
    },
    onError: handleSubscriptionError('onMessageDelete')
  });

  const onMessageTypingSub = trpc.messages.onTyping.subscribe(undefined, {
    onData: ({
      userId,
      channelId,
      parentMessageId
    }: {
      userId: number;
      channelId: number;
      parentMessageId?: number;
    }) => {
      logDebug('[EVENTS] messages.onTyping', {
        userId,
        channelId,
        parentMessageId
      });
      addTypingUser({ channelId, parentMessageId }, userId);
      dispatchClientEvent('message:typing', {
        channelId,
        userId,
        parentMessageId
      });
    },
    onError: handleSubscriptionError('onMessageTyping')
  });

  const onThreadReplyCountUpdateSub =
    trpc.messages.onThreadReplyCountUpdate.subscribe(undefined, {
      onData: ({
        messageId,
        channelId,
        replyCount,
        replyUserIds
      }: TThreadSummary & {
        messageId: number;
        channelId: number;
      }) => {
        logDebug('[EVENTS] messages.onThreadReplyCountUpdate', {
          messageId,
          channelId,
          replyCount,
          replyUserIds
        });
        updateThreadSummary(channelId, messageId, {
          replyCount,
          replyUserIds
        });
        dispatchClientEvent('thread:updated', {
          parentMessageId: messageId,
          channelId,
          replyCount,
          replyUserIds
        });
      },
      onError: handleSubscriptionError('onThreadReplyCountUpdate')
    });

  return () => {
    onMessageSub.unsubscribe();
    onMessageUpdateSub.unsubscribe();
    onMessageDeleteSub.unsubscribe();
    onMessageTypingSub.unsubscribe();
    onThreadReplyCountUpdateSub.unsubscribe();
  };
};

export { subscribeToMessages };
