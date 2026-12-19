import { ErrorBoundary } from '@/components/error-boundary';
import { useAlwaysShowAllEmbeds } from '@/features/app/hooks';
import { PluginIdContext } from '@/features/server/plugins/plugin-id-context';
import { LocalStorageKey } from '@/helpers/storage';
import { Button, IconButton, Tooltip } from '@sharkord/ui';
import { X } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { YoutubeOverride } from '../overrides/youtube';
import { OpenGraph } from './open-graph';
import type { TFoundEmbed } from './types';
import { useStoredKeys } from './use-stored-keys';

type TEmbedItemProps = {
  embed: TFoundEmbed;
  onHide: (embedKey: string) => void;
};

const EmbedContent = memo(({ embed }: { embed: TFoundEmbed }) => {
  if (embed.type === 'youtube') {
    return <YoutubeOverride videoId={embed.videoId} />;
  }

  if (embed.type === 'open_graph') {
    return <OpenGraph preview={embed.preview} />;
  }

  const { pluginId, provider, props } = embed;

  const Component = provider.component;

  const preview = props.preview ?? {
    key: embed.key,
    url: props.url.href,
    hostname: props.url.hostname,
    title: props.url.href
  };

  return (
    <ErrorBoundary
      key={`${pluginId}:${provider.id}`}
      fallback={<OpenGraph preview={preview} />}
    >
      <PluginIdContext.Provider value={pluginId}>
        <Component {...props} />
      </PluginIdContext.Provider>
    </ErrorBoundary>
  );
});

const EmbedItem = memo(({ embed, onHide }: TEmbedItemProps) => {
  const { t } = useTranslation();

  const onHideClick = useCallback(() => onHide(embed.key), [embed.key, onHide]);

  return (
    <div className="group flex items-start">
      <div className="min-w-0">
        <EmbedContent embed={embed} />
      </div>

      <Tooltip content={t('hideEmbed')}>
        <IconButton
          icon={X}
          variant="ghost"
          size="sm"
          aria-label={t('hideEmbed')}
          onClick={onHideClick}
          className="mt-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        />
      </Tooltip>
    </div>
  );
});

type TMessageEmbedsProps = {
  messageId: number;
  embeds: TFoundEmbed[];
};

const MessageEmbeds = memo(({ messageId, embeds }: TMessageEmbedsProps) => {
  const { t } = useTranslation();
  const alwaysShowAllEmbeds = useAlwaysShowAllEmbeds();
  const { keySet: hiddenKeys, add: addHiddenKey } = useStoredKeys(
    LocalStorageKey.HIDDEN_EMBEDS
  );
  const { keySet: expandedKeys, add: addExpandedKey } = useStoredKeys(
    LocalStorageKey.EXPANDED_EMBEDS
  );

  const isExpanded =
    alwaysShowAllEmbeds || expandedKeys.has(messageId.toString());

  const visibleEmbeds = useMemo(
    () => embeds.filter(({ key }) => !hiddenKeys.has(`${messageId}:${key}`)),
    [embeds, hiddenKeys, messageId]
  );

  const shownEmbeds = useMemo(
    () => (isExpanded ? visibleEmbeds : visibleEmbeds.slice(0, 1)),
    [isExpanded, visibleEmbeds]
  );

  const collapsedCount = visibleEmbeds.length - shownEmbeds.length;

  const onHide = useCallback(
    (embedKey: string) => addHiddenKey(`${messageId}:${embedKey}`),
    [addHiddenKey, messageId]
  );

  const onShowAll = useCallback(
    () => addExpandedKey(messageId.toString()),
    [addExpandedKey, messageId]
  );

  return (
    <>
      {shownEmbeds.map((embed) => (
        <EmbedItem key={embed.key} embed={embed} onHide={onHide} />
      ))}

      {collapsedCount > 0 && (
        <Button
          variant="link"
          size="sm"
          onClick={onShowAll}
          className="h-auto w-fit px-2 py-0 text-xs text-muted-foreground"
        >
          {t('showMoreEmbeds', { count: collapsedCount })}
        </Button>
      )}
    </>
  );
});

export { MessageEmbeds };
