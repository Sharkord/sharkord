import { getTRPCClient } from '@/lib/trpc';
import {
  prepareMessageHtml,
  type TPluginMessageActions
} from '@sharkord/shared';

const sendMessage = async (
  channelId: number,
  content: string,
  parentMessageId?: number,
  replyToMessageId?: number
) => {
  const trpc = getTRPCClient();

  await trpc.messages.send.mutate({
    channelId,
    parentMessageId,
    replyToMessageId,
    content: prepareMessageHtml(`<p>${content}</p>`),
    files: []
  });
};

export const messageActions: TPluginMessageActions = {
  sendMessage,
  replyToMessage: ({ channelId, messageId, parentMessageId }, content) =>
    sendMessage(channelId, content, parentMessageId, messageId),
  editMessage: async (messageId, content) => {
    const trpc = getTRPCClient();

    await trpc.messages.edit.mutate({
      messageId,
      content: prepareMessageHtml(`<p>${content}</p>`)
    });
  },
  deleteMessage: async (messageId) => {
    const trpc = getTRPCClient();

    await trpc.messages.delete.mutate({ messageId });
  },
  toggleReaction: async (messageId, emoji) => {
    const trpc = getTRPCClient();

    await trpc.messages.toggleReaction.mutate({ messageId, emoji });
  },
  setMessagePinned: async (messageId, pinned) => {
    const trpc = getTRPCClient();

    await trpc.messages.togglePin.mutate({ messageId, pinned });
  }
};
