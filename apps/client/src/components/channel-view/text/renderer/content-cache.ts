import { isEmojiOnlyMessage, type TJoinedMessage } from '@sharkord/shared';
import parse, { type DOMNode } from 'html-react-parser';
import type { ReactNode } from 'react';
import { extractLinkHrefs } from './helpers';
import { readFromCache, writeToCache } from './lru-cache';
import { renderPluginNode, type TActiveRenderers } from './plugin-renderers';
import { serializer } from './serializer';

const parsedMessageCache = new Map<string, ReactNode>();
const pluginCaches = new WeakMap<TActiveRenderers, Map<string, ReactNode>>();
const emojiOnlyCache = new Map<string, boolean>();
const linkHrefsCache = new Map<string, string[]>();

const hashContent = (content: string) => {
  let hash = 0;

  for (let i = 0; i < content.length; i++) {
    hash = (Math.imul(31, hash) + content.charCodeAt(i)) | 0;
  }

  return hash.toString(36);
};

// the content has to take part in the key because a plugin command rewrites a
// message's content without touching editedAt
const getMessageContentCacheKey = (message: TJoinedMessage) =>
  `${message.id}:${message.editedAt ?? 0}:${hashContent(message.content ?? '')}`;

const getParsedMessageHtml = (
  message: TJoinedMessage,
  entries?: TActiveRenderers
) => {
  let cache = parsedMessageCache;

  if (entries?.length) {
    const existing = pluginCaches.get(entries);

    cache = existing ?? new Map<string, ReactNode>();

    if (!existing) {
      pluginCaches.set(entries, cache);
    }
  }

  const cacheKey = getMessageContentCacheKey(message);
  const cached = readFromCache(cache, cacheKey);

  if (cached !== undefined) return cached;

  const parsed = parse(message.content ?? '', {
    replace: (domNode: DOMNode) => {
      const native = serializer(domNode, message.id);

      if (native || !entries?.length) return native;

      return renderPluginNode(domNode, message, entries);
    }
  });

  writeToCache(cache, cacheKey, parsed);

  return parsed;
};

const getIsEmojiOnly = (message: TJoinedMessage) => {
  const cacheKey = getMessageContentCacheKey(message);
  const cached = readFromCache(emojiOnlyCache, cacheKey);

  if (cached !== undefined) return cached;

  const emojiOnly = isEmojiOnlyMessage(message.content);

  writeToCache(emojiOnlyCache, cacheKey, emojiOnly);

  return emojiOnly;
};

// embeds render below the message instead of replacing the link to avoid having invalid html
const getMessageLinkHrefs = (message: TJoinedMessage) => {
  const cacheKey = getMessageContentCacheKey(message);
  const cached = readFromCache(linkHrefsCache, cacheKey);

  if (cached !== undefined) return cached;

  const linkHrefs = extractLinkHrefs(message.content ?? '');

  writeToCache(linkHrefsCache, cacheKey, linkHrefs);

  return linkHrefs;
};

export { getIsEmojiOnly, getMessageLinkHrefs, getParsedMessageHtml };
