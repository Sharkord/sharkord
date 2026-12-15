import { resolveServerUrl } from '@/helpers/get-file-url';
import type { TJoinedMessage } from '@sharkord/shared';
import { htmlToDOM, type DOMNode, type Element } from 'html-react-parser';
import type {
  TFoundEmbed,
  TFoundMedia,
  TFoundOpenGraph,
  TMessageMetadataLike,
  TPreviewProviders
} from './types';

const normalizeComparableUrl = (href: string): string => {
  try {
    const url = new URL(href);

    url.hash = '';

    return url.toString();
  } catch {
    return href;
  }
};

const getDisplayHostname = (href: string): string => {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
};

const getYoutubeVideoId = (url: URL) => {
  const hostname = url.hostname.replace(/^www\./, '');

  if (hostname === 'youtu.be') {
    return url.pathname.split('/').filter(Boolean)[0] ?? undefined;
  }

  if (!hostname.endsWith('youtube.com')) {
    return undefined;
  }

  const [firstSegment, secondSegment] = url.pathname.split('/').filter(Boolean);

  if (url.pathname === '/watch') {
    return url.searchParams.get('v') ?? undefined;
  }

  if (firstSegment && ['shorts', 'embed', 'v', 'live'].includes(firstSegment)) {
    return secondSegment ?? undefined;
  }

  return undefined;
};

const getYoutubeInfo = (
  href: string
): {
  isYoutube: boolean;
  videoId: string | undefined;
} => {
  try {
    const url = new URL(href);
    const videoId = getYoutubeVideoId(url);

    return { isYoutube: !!videoId, videoId };
  } catch {
    // ignore
  }

  return { isYoutube: false, videoId: undefined };
};

// html-dom-parser bundles its own copy of domhandler, so the nodes it builds are
// never `instanceof` the Element that html-react-parser exports
const isElementNode = (node: DOMNode): node is Element => node.type === 'tag';

const collectLinkHrefs = (nodes: DOMNode[]): string[] =>
  nodes.flatMap((node) => {
    if (!isElementNode(node)) return [];

    const childHrefs = collectLinkHrefs(node.children as DOMNode[]);

    if (node.name === 'a' && node.attribs.href) {
      return [node.attribs.href, ...childHrefs];
    }

    return childHrefs;
  });

const extractLinkHrefs = (html: string): string[] =>
  collectLinkHrefs(htmlToDOM(html));

const matchesPluginLink = (href: string, matches: (url: URL) => boolean) => {
  if (!/^https?:\/\//i.test(href)) return false;

  try {
    return matches(new URL(href)) === true;
  } catch {
    return false;
  }
};

const findPreviewProvider = (href: string, providers: TPreviewProviders) => {
  for (const { pluginId, renderers } of providers) {
    const provider = renderers.find(({ matches }) =>
      matchesPluginLink(href, matches)
    );

    if (provider) return { pluginId, provider };
  }
};

const buildMessageEmbeds = (
  hrefs: string[],
  previews: TFoundOpenGraph[],
  plugins?: {
    providers: TPreviewProviders;
    message: Pick<TJoinedMessage, 'id' | 'channelId' | 'userId' | 'metadata'>;
  }
): TFoundEmbed[] => {
  const previewByUrl = new Map(
    previews.map((preview) => [normalizeComparableUrl(preview.url), preview])
  );
  const embeds = new Map<string, TFoundEmbed>();

  const mediaUrls = new Set<string>();

  if (plugins?.providers.length) {
    for (const entry of plugins.message.metadata ?? []) {
      if (entry?.url && isMediaMetadata(entry)) {
        mediaUrls.add(normalizeComparableUrl(entry.url));
      }
    }
  }

  for (const href of hrefs) {
    const { videoId } = getYoutubeInfo(href);

    if (videoId) {
      const key = `youtube:${videoId}`;

      if (!embeds.has(key)) {
        embeds.set(key, { key, type: 'youtube', videoId });
      }

      continue;
    }

    const normalized = normalizeComparableUrl(href);
    const preview = previewByUrl.get(normalized);
    const key = preview?.key ?? `open-graph:${normalized}`;

    if (embeds.has(key)) continue;

    if (plugins?.providers.length && !mediaUrls.has(normalized)) {
      const match = findPreviewProvider(href, plugins.providers);

      if (match) {
        const { id, channelId, userId } = plugins.message;

        embeds.set(key, {
          key,
          type: 'plugin',
          ...match,
          props: {
            url: new URL(href),
            messageId: id,
            channelId,
            userId,
            preview
          }
        });

        continue;
      }
    }

    if (preview) {
      embeds.set(preview.key, {
        key: preview.key,
        type: 'open_graph',
        preview
      });
    }
  }

  for (const preview of previews) {
    if (!embeds.has(preview.key)) {
      embeds.set(preview.key, {
        key: preview.key,
        type: 'open_graph',
        preview
      });
    }
  }

  return [...embeds.values()];
};

const hasSpecializedLinkOverride = (href: string): boolean => {
  const { isYoutube } = getYoutubeInfo(href);

  return isYoutube;
};

const DIRECT_MEDIA_TYPES = new Set(['image', 'video', 'audio']);

const isMediaMetadata = (metadata: TMessageMetadataLike | null | undefined) => {
  return !!metadata?.mediaType && DIRECT_MEDIA_TYPES.has(metadata.mediaType);
};

const extractMessageOpenGraph = (
  message: TJoinedMessage,
  media: TFoundMedia[]
): TFoundOpenGraph[] => {
  const directMediaUrls = new Set(
    media.map((item) => normalizeComparableUrl(item.url))
  );
  const seenPreviewUrls = new Set<string>();

  return (message.metadata ?? [])
    .map((metadata) => {
      const metadataEntry = metadata as TMessageMetadataLike;

      if (
        !metadataEntry ||
        metadataEntry.kind === 'media' ||
        isMediaMetadata(metadataEntry)
      ) {
        return undefined;
      }

      if (!metadataEntry.url || hasSpecializedLinkOverride(metadataEntry.url)) {
        return undefined;
      }

      const normalizedUrl = normalizeComparableUrl(metadataEntry.url);

      if (seenPreviewUrls.has(normalizedUrl)) {
        return undefined;
      }

      seenPreviewUrls.add(normalizedUrl);

      const images = (metadataEntry.images ?? []).map(resolveServerUrl);
      const [favicon] = metadataEntry.favicons ?? [];

      const imageUrl = images.find((url) => {
        return !directMediaUrls.has(normalizeComparableUrl(url));
      });

      const preview: TFoundOpenGraph = {
        key: `open-graph:${normalizedUrl}`,
        url: metadataEntry.url,
        hostname: getDisplayHostname(metadataEntry.url),
        title: metadataEntry.title,
        siteName: metadataEntry.siteName,
        description: metadataEntry.description,
        imageUrl,
        faviconUrl: favicon ? resolveServerUrl(favicon) : undefined
      };

      const hasRenderableContent =
        !!preview.title ||
        !!preview.siteName ||
        !!preview.description ||
        !!preview.imageUrl ||
        !!preview.faviconUrl;

      return hasRenderableContent ? preview : undefined;
    })
    .filter((item): item is TFoundOpenGraph => !!item);
};

export {
  buildMessageEmbeds,
  extractLinkHrefs,
  extractMessageOpenGraph,
  getDisplayHostname,
  getYoutubeInfo,
  getYoutubeVideoId,
  hasSpecializedLinkOverride,
  isElementNode,
  matchesPluginLink,
  normalizeComparableUrl
};
