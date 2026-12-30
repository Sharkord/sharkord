import { ErrorBoundary } from '@/components/error-boundary';
import { PluginMessageComponents } from '@/components/plugin-message-components';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { RelativeTime } from '@/components/relative-time';
import { useDisableEmbeds } from '@/features/app/hooks';
import { requestConfirmation } from '@/features/dialogs/actions';
import {
  useActiveLinkPreviews,
  useActiveMessageRenderers,
  useRendersPluginMessageComponents
} from '@/features/server/hooks';
import { useOwnUserId, useUserById } from '@/features/server/users/hooks';
import { getFileUrl } from '@/helpers/get-file-url';
import { getRenderedUsername } from '@/helpers/get-rendered-username';
import { getTRPCClient } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { PluginSlot, TestId, type TJoinedMessage } from '@sharkord/shared';
import { Tooltip } from '@sharkord/ui';
import { Clock } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileCard } from '../file-card';
import { MessageReactions } from '../message-reactions';
import { CommandResultContext } from '../overrides/command-context';
import {
  getIsEmojiOnly,
  getMessageLinkHrefs,
  getParsedMessageHtml
} from './content-cache';
import { buildMessageEmbeds, extractMessageOpenGraph } from './helpers';
import { Media } from './media';
import { extractMessageMedia } from './media-cache';
import { MessageEmbeds } from './message-embeds';
import { MessageRenderFallback } from './message-render-fallback';

type TMessageRendererProps = {
  message: TJoinedMessage;
  disableFiles?: boolean;
  disableReactions?: boolean;
  disablePluginComponents?: boolean;
};

const MessageRenderer = memo(
  ({
    message,
    disableFiles,
    disableReactions,
    disablePluginComponents
  }: TMessageRendererProps) => {
    const { t } = useTranslation();
    const ownUserId = useOwnUserId();
    const editedByUser = useUserById(message.editedBy ?? -1);
    const disableEmbeds = useDisableEmbeds();
    const isOwnMessage = useMemo(
      () => message.userId === ownUserId,
      [message.userId, ownUserId]
    );

    const emojiOnly = useMemo(() => getIsEmojiOnly(message), [message]);

    const pluginProps = useMemo(
      () => ({ messageId: message.id, channelId: message.channelId }),
      [message.id, message.channelId]
    );

    const attachments = useMemo(
      () =>
        message.files.map((file) => ({
          file,
          target: { fileId: file.id, ...pluginProps }
        })),
      [message.files, pluginProps]
    );

    const renderers = useActiveMessageRenderers();
    const componentsPluginId = message.pluginId ?? message.commandPluginId;
    const rendersComponents = useRendersPluginMessageComponents(
      componentsPluginId,
      message.pluginComponents
    );
    const showsComponents = rendersComponents && !disablePluginComponents;

    const messageHtml = useMemo(
      () =>
        getParsedMessageHtml(
          message,
          disablePluginComponents ? undefined : renderers
        ),
      [message, disablePluginComponents, renderers]
    );

    const onRemoveFileClick = useCallback(
      async (fileId: number) => {
        if (!fileId) return;

        const choice = await requestConfirmation({
          title: t('deleteFileTitle'),
          message: t('deleteFileMsg'),
          confirmLabel: t('deleteLabel'),
          variant: 'danger'
        });

        if (!choice) return;

        const trpc = getTRPCClient();

        try {
          await trpc.files.delete.mutate({
            fileId
          });

          toast.success(t('fileDeleted'));
        } catch {
          toast.error(t('failedDeleteFile'));
        }
      },
      [t]
    );

    const allMedia = useMemo(() => extractMessageMedia(message), [message]);

    const shownMedia = useMemo(
      () =>
        disableEmbeds ? allMedia.filter(({ fromLink }) => !fromLink) : allMedia,
      [allMedia, disableEmbeds]
    );

    const providers = useActiveLinkPreviews();

    const embeds = useMemo(
      () =>
        buildMessageEmbeds(
          getMessageLinkHrefs(message),
          extractMessageOpenGraph(message, allMedia),
          providers?.length && !disableEmbeds && !disablePluginComponents
            ? { providers, message }
            : undefined
        ),
      [message, allMedia, providers, disableEmbeds, disablePluginComponents]
    );

    return (
      <div className="flex flex-col gap-1">
        <PluginSlotRenderer
          slotId={PluginSlot.MESSAGE_BEFORE_CONTENT}
          props={pluginProps}
        />
        <div
          className={cn(
            'prose max-w-full wrap-break-word msg-content',
            emojiOnly && 'emoji-only',
            message.editedAt && 'msg-edited'
          )}
        >
          <ErrorBoundary
            fallback={(error, reset) => (
              <MessageRenderFallback error={error} reset={reset} />
            )}
          >
            <CommandResultContext.Provider value={showsComponents}>
              {messageHtml}
            </CommandResultContext.Provider>
          </ErrorBoundary>
          {message.editedAt && (
            <Tooltip
              content={
                <div className="flex flex-col gap-1">
                  <RelativeTime date={new Date(message.editedAt)}>
                    {(relativeTime) => (
                      <span className="text-secondary text-xs">
                        {editedByUser
                          ? getRenderedUsername(editedByUser)
                          : t('unknownUser')}{' '}
                        {relativeTime}
                      </span>
                    )}
                  </RelativeTime>
                </div>
              }
            >
              <span className="msg-edit ml-1 text-xs text-muted-foreground">
                {t('edited')}
              </span>
            </Tooltip>
          )}
        </div>

        {showsComponents && componentsPluginId && message.pluginComponents && (
          <PluginMessageComponents
            pluginId={componentsPluginId}
            messageId={message.id}
            channelId={message.channelId}
            components={message.pluginComponents}
          />
        )}

        <Media media={shownMedia} />
        {!disableEmbeds && embeds.length > 0 && (
          <MessageEmbeds messageId={message.id} embeds={embeds} />
        )}

        {!disableReactions && (
          <MessageReactions
            reactions={message.reactions}
            messageId={message.id}
          />
        )}

        <PluginSlotRenderer
          slotId={PluginSlot.MESSAGE_FOOTER}
          props={pluginProps}
        />

        {attachments.length > 0 && !disableFiles && (
          <div className="flex gap-1 flex-wrap">
            {attachments.map(({ file, target }) => (
              <FileCard
                attachment={target}
                key={file.id}
                name={file.originalName}
                extension={file.extension}
                size={file.size}
                expiresAt={file.expiresAt}
                onRemove={
                  isOwnMessage ? () => onRemoveFileClick(file.id) : undefined
                }
                href={getFileUrl(file)}
              />
            ))}
          </div>
        )}

        {message.filesExpired && (
          <div
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            data-testid={TestId.FILES_EXPIRED_NOTICE}
          >
            <Clock className="size-3.5 shrink-0" />
            <span>{t('filesExpired')}</span>
          </div>
        )}
      </div>
    );
  }
);

export { MessageRenderer };
