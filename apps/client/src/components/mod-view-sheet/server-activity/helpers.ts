import type { TAdminMessages } from '@/features/server/admin/hooks';
import { extractUrls, type TMessage } from '@sharkord/shared';

export const getActivitySources = (
  messages: Pick<
    TAdminMessages[number],
    'id' | 'channelId' | 'parentMessageId' | 'content' | 'fileIds'
  >[],
  channels: { id: number }[]
) => {
  const channelIds = new Set(channels.map(({ id }) => id));
  const links = new Set<string>();
  type TSource = Pick<TMessage, 'id' | 'channelId' | 'parentMessageId'>;
  const linkSources = new Map<string, TSource>();
  const fileSources = new Map<number, TSource>();

  // messages arrive newest first, so keep the first visible occurrence
  for (const message of messages) {
    const visible = channelIds.has(message.channelId);

    for (const url of extractUrls(message.content ?? '')) {
      links.add(url);

      if (visible && !linkSources.has(url)) {
        linkSources.set(url, message);
      }
    }

    if (!visible) continue;

    for (const id of message.fileIds) {
      if (!fileSources.has(id)) {
        fileSources.set(id, message);
      }
    }
  }

  return { links: Array.from(links), linkSources, fileSources, channelIds };
};
