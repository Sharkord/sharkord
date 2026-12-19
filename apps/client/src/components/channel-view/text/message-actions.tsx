import { EmojiPicker } from '@/components/emoji-picker';
import { useRecentEmojis } from '@/components/emoji-picker/use-recent-emojis';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { Protect } from '@/components/protect';
import {
  shouldUseFallbackImage,
  withoutShadowedEmojis,
  type TEmojiItem
} from '@/components/tiptap-input/helpers';
import { openThreadSidebar } from '@/features/app/actions';
import { useIsShiftHeld } from '@/features/app/hooks';
import { requestConfirmation } from '@/features/dialogs/actions';
import { useCustomEmojis } from '@/features/server/emojis/hooks';
import { getTRPCClient } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Permission, PluginSlot, TestId } from '@sharkord/shared';
import { IconButton } from '@sharkord/ui';
import {
  MessageSquareText,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Smile,
  Trash,
  Trash2
} from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

const MAX_QUICK_EMOJIS = 4;

type TMessageActionsProps = {
  isTouchOpen?: boolean;
  messageId: number;
  channelId: number;
  onEdit: () => void;
  onReply?: () => void;
  onActionDone: () => void;
  canManage: boolean;
  editable: boolean;
  parentMessageId?: number;
  isPinned?: boolean;
};

type TQuickReactionButtonProps = {
  emoji: TEmojiItem;
  onSelect: (emoji: TEmojiItem) => void;
};

const QuickReactionButton = memo(
  ({ emoji, onSelect }: TQuickReactionButtonProps) => {
    const handleClick = useCallback(() => onSelect(emoji), [onSelect, emoji]);

    return (
      <button
        type="button"
        onClick={handleClick}
        className="w-6 h-6 flex items-center justify-center hover:bg-accent rounded-md transition-colors text-md"
        title={`:${emoji.shortcodes[0]}:`}
      >
        {emoji.emoji && !shouldUseFallbackImage(emoji) ? (
          <span>{emoji.emoji}</span>
        ) : emoji.fallbackImage ? (
          <img
            src={emoji.fallbackImage}
            alt={emoji.name}
            className="w-5 h-5 object-contain"
          />
        ) : (
          <span>{emoji.name}</span>
        )}
      </button>
    );
  }
);

const MessageActions = memo(
  ({
    isTouchOpen,
    onEdit,
    messageId,
    channelId,
    canManage,
    editable,
    parentMessageId,
    isPinned,
    onReply,
    onActionDone
  }: TMessageActionsProps) => {
    const { t } = useTranslation();
    const { recentEmojis } = useRecentEmojis();
    const customEmojis = useCustomEmojis();

    // a built-in picked before a custom emoji took its name would show itself
    // but react with the custom one
    const recentEmojisToShow = useMemo(() => {
      const reachableEmojis = withoutShadowedEmojis(recentEmojis, customEmojis);

      return reachableEmojis.slice(0, MAX_QUICK_EMOJIS);
    }, [recentEmojis, customEmojis]);

    const isShiftHeld = useIsShiftHeld();

    const pluginProps = useMemo(
      () => ({ messageId, channelId, parentMessageId, pinned: isPinned }),
      [messageId, channelId, parentMessageId, isPinned]
    );

    const onDeleteClick = useCallback(async () => {
      onActionDone();

      if (!isShiftHeld) {
        const choice = await requestConfirmation({
          title: t('deleteMessageTitle'),
          message: t('deleteMessageConfirm'),
          confirmLabel: t('deleteLabel'),
          cancelLabel: t('cancel'),
          variant: 'danger'
        });

        if (!choice) return;
      }

      const trpc = getTRPCClient();
      try {
        await trpc.messages.delete.mutate({ messageId });
        toast.success(t('messageDeleted'));
      } catch {
        toast.error(t('failedDeleteMessage'));
      }
    }, [onActionDone, isShiftHeld, messageId, t]);

    const onEmojiSelect = useCallback(
      async (emoji: TEmojiItem) => {
        onActionDone();

        const trpc = getTRPCClient();

        try {
          await trpc.messages.toggleReaction.mutate({
            messageId,
            emoji: emoji.shortcodes[0]
          });
        } catch (error) {
          toast.error(t('failedAddReaction'));

          console.error('Error adding reaction:', error);
        }
      },
      [onActionDone, messageId, t]
    );

    const onReplyClick = useCallback(() => {
      onActionDone();
      openThreadSidebar(messageId, channelId);
    }, [onActionDone, messageId, channelId]);

    const onPinClick = useCallback(async () => {
      onActionDone();

      const trpc = getTRPCClient();

      try {
        await trpc.messages.setPinned.mutate({ messageId, pinned: !isPinned });

        toast.success(t('messagePinToggled'));
      } catch (error) {
        toast.error(t('failedTogglePin'));

        console.error('Error toggling pin status:', error);
      }
    }, [onActionDone, messageId, isPinned, t]);

    return (
      <div
        className={cn(
          'gap-1 absolute right-0 -top-6 z-10 hidden group-hover:flex [&:has([data-state=open])]:flex items-center space-x-1 rounded-lg shadow-lg border border-border p-2 transition-all bg-background pointer-coarse:-top-9 pointer-coarse:gap-2',
          isTouchOpen && 'flex'
        )}
      >
        {onReply && (
          <IconButton
            size="sm"
            variant="ghost"
            icon={Reply}
            onClick={onReply}
            title={t('replyToMessage')}
          />
        )}
        {!parentMessageId && (
          <IconButton
            size="sm"
            variant="ghost"
            icon={MessageSquareText}
            onClick={onReplyClick}
            title={t('replyInThread')}
            data-testid={TestId.MESSAGE_REPLY_IN_THREAD}
          />
        )}
        {canManage && (
          <>
            <IconButton
              size="sm"
              variant="ghost"
              icon={Pencil}
              onClick={onEdit}
              disabled={!editable}
              title={t('editMessage')}
            />

            <IconButton
              size="sm"
              variant="ghost"
              icon={isShiftHeld ? Trash2 : Trash}
              className={isShiftHeld ? 'text-destructive' : ''}
              onClick={onDeleteClick}
              title={t('deleteMessageTitle')}
              data-testid={TestId.MESSAGE_DELETE}
            />
          </>
        )}
        {!parentMessageId && (
          <Protect permission={Permission.PIN_MESSAGES}>
            <IconButton
              size="sm"
              variant="ghost"
              icon={isPinned ? PinOff : Pin}
              onClick={onPinClick}
              title={isPinned ? t('unpinMessage') : t('pinMessage')}
            />
          </Protect>
        )}

        <PluginSlotRenderer
          slotId={PluginSlot.MESSAGE_ACTIONS}
          props={pluginProps}
        />

        <Protect permission={Permission.REACT_TO_MESSAGES}>
          <div className="flex items-center space-x-0.5 border-l pl-1 gap-1">
            {recentEmojisToShow.map((emoji) => (
              <QuickReactionButton
                key={emoji.name}
                emoji={emoji}
                onSelect={onEmojiSelect}
              />
            ))}

            <EmojiPicker onEmojiSelect={onEmojiSelect}>
              <IconButton
                size="sm"
                variant="ghost"
                icon={Smile}
                title={t('addReaction')}
              />
            </EmojiPicker>
          </div>
        </Protect>
      </div>
    );
  }
);

export { MessageActions };
