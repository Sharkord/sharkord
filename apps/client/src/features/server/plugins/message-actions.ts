import { uploadFiles } from '@/helpers/upload-file';
import { getTRPCClient } from '@/lib/trpc';
import {
  prepareMessageHtml,
  type TPluginMessageActions,
  type TPluginSendOptions
} from '@sharkord/shared';

const sendMessage = async (
  channelId: number,
  content: string,
  options?: TPluginSendOptions,
  replyToMessageId?: number
) => {
  const files = options?.files ?? [];
  const uploaded = await uploadFiles(files);

  if (uploaded.length !== files.length) {
    throw new Error('Upload failed');
  }

  const trpc = getTRPCClient();

  await trpc.messages.send.mutate({
    channelId,
    parentMessageId: options?.parentMessageId,
    replyToMessageId,
    content: prepareMessageHtml(`<p>${content}</p>`),
    files: uploaded.map(({ id }) => id)
  });
};

export const messageActions: TPluginMessageActions = {
  getMessage: (messageId) => {
    const trpc = getTRPCClient();

    return trpc.messages.getOne.query({ messageId });
  },
  getMessages: (channelId, options) => {
    const trpc = getTRPCClient();

    return trpc.messages.get.query({ ...options, channelId });
  },
  getThreadMessages: (parentMessageId, options) => {
    const trpc = getTRPCClient();

    return trpc.messages.getThread.query({ ...options, parentMessageId });
  },
  getPinnedMessages: (channelId) => {
    const trpc = getTRPCClient();

    return trpc.messages.getPinned.query({ channelId });
  },
  searchMessages: (query) => {
    const trpc = getTRPCClient();

    return trpc.messages.search.query({ query });
  },
  sendMessage,
  replyToMessage: (
    { channelId, messageId, parentMessageId },
    content,
    options
  ) =>
    sendMessage(
      channelId,
      content,
      { parentMessageId, files: options?.files },
      messageId
    ),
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

    await trpc.messages.setPinned.mutate({ messageId, pinned });
  }
};
