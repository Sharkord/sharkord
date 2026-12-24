import { EmojiPickerPanel } from '@/components/emoji-picker/picker-panel';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { useCan } from '@/features/server/hooks';
import { cn } from '@/lib/utils';
import {
  getPlainTextFromHtml,
  Permission,
  PluginSlot,
  type TJoinedMessage
} from '@sharkord/shared';
import { Dialog, DialogContent, DialogTitle } from '@sharkord/ui';
import {
  Copy,
  MessageSquareText,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Smile,
  Trash,
  type LucideIcon
} from 'lucide-react';
import {
  memo,
  useCallback,
  useMemo,
  useState,
  type MouseEvent,
  type TouchEvent
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useMessageActions } from './hooks/use-message-actions';
import { QuickReactionButton } from './quick-reaction-button';

const MAX_QUICK_EMOJIS = 6;

// react sends the sheet's events through the message that opened it, where they would count
// as another long press and as a swipe on the page
const stopPropagation = (event: MouseEvent | TouchEvent) => {
  event.stopPropagation();
};

const preventDefault = (event: Event) => {
  event.preventDefault();
};

type TTouchActionProps = {
  icon: LucideIcon;
  label: string;
  isDestructive?: boolean;
  onClick: () => void;
};

const TouchAction = memo(
  ({ icon: Icon, label, isDestructive, onClick }: TTouchActionProps) => (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-12 w-full items-center gap-4 rounded-lg px-3 text-left active:bg-accent',
        isDestructive && 'text-destructive'
      )}
    >
      <Icon className="size-5 shrink-0" />
      {label}
    </button>
  )
);

type TMessageTouchActionsProps = {
  isOpen: boolean;
  message: TJoinedMessage;
  canManage: boolean;
  onEdit: () => void;
  onReply: () => void;
  onClose: () => void;
};

const MessageTouchActions = memo(
  ({
    isOpen,
    message,
    canManage,
    onEdit,
    onReply,
    onClose
  }: TMessageTouchActionsProps) => {
    const { t } = useTranslation();
    const can = useCan();
    const [isPickingEmoji, setIsPickingEmoji] = useState(false);
    const { id, channelId, pinned, parentMessageId, content, editable } =
      message;

    const isPinned = pinned ?? false;
    const canReact = can(Permission.REACT_TO_MESSAGES);

    const handleClose = useCallback(() => {
      setIsPickingEmoji(false);
      onClose();
    }, [onClose]);

    const { recentEmojis, onDelete, onReact, onReplyInThread, onTogglePin } =
      useMessageActions({
        messageId: id,
        channelId,
        isPinned,
        onActionDone: handleClose
      });

    const quickEmojis = useMemo(
      () => recentEmojis.slice(0, MAX_QUICK_EMOJIS),
      [recentEmojis]
    );

    const pluginProps = useMemo(
      () => ({
        messageId: id,
        channelId,
        parentMessageId: parentMessageId ?? undefined,
        pinned: isPinned
      }),
      [id, channelId, parentMessageId, isPinned]
    );

    const text = useMemo(() => getPlainTextFromHtml(content ?? ''), [content]);

    const handleOpenChange = useCallback(
      (open: boolean) => {
        if (open) return;

        handleClose();
      },
      [handleClose]
    );

    const handlePickEmoji = useCallback(() => setIsPickingEmoji(true), []);

    const handleReply = useCallback(() => {
      handleClose();
      onReply();
    }, [handleClose, onReply]);

    const handleEdit = useCallback(() => {
      handleClose();
      onEdit();
    }, [handleClose, onEdit]);

    const handleCopy = useCallback(async () => {
      handleClose();

      try {
        await navigator.clipboard.writeText(text);
        toast.success(t('copied'));
      } catch {
        toast.error(t('failedCopyMessage'));
      }
    }, [handleClose, t, text]);

    return (
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent
          aria-describedby={undefined}
          className="gap-2 p-3 pt-6"
          onCloseAutoFocus={preventDefault}
          onContextMenu={stopPropagation}
          onTouchStart={stopPropagation}
          onTouchMove={stopPropagation}
          onTouchEnd={stopPropagation}
        >
          <DialogTitle className="sr-only">{t('messageActions')}</DialogTitle>
          {isPickingEmoji ? (
            <div className="h-[60dvh]">
              <EmojiPickerPanel onEmojiSelect={onReact} />
            </div>
          ) : (
            <>
              {canReact && quickEmojis.length > 0 && (
                <div className="flex justify-between px-1 pb-2">
                  {quickEmojis.map((emoji) => (
                    <QuickReactionButton
                      key={emoji.name}
                      isLarge
                      emoji={emoji}
                      onSelect={onReact}
                    />
                  ))}
                </div>
              )}
              <div>
                {canReact && (
                  <TouchAction
                    icon={Smile}
                    label={t('addReaction')}
                    onClick={handlePickEmoji}
                  />
                )}
                <TouchAction
                  icon={Reply}
                  label={t('replyToMessage')}
                  onClick={handleReply}
                />
                {!parentMessageId && (
                  <TouchAction
                    icon={MessageSquareText}
                    label={t('replyInThread')}
                    onClick={onReplyInThread}
                  />
                )}
                {text && (
                  <TouchAction
                    icon={Copy}
                    label={t('copyText')}
                    onClick={handleCopy}
                  />
                )}
                {!parentMessageId && can(Permission.PIN_MESSAGES) && (
                  <TouchAction
                    icon={isPinned ? PinOff : Pin}
                    label={isPinned ? t('unpinMessage') : t('pinMessage')}
                    onClick={onTogglePin}
                  />
                )}
                {canManage && editable && (
                  <TouchAction
                    icon={Pencil}
                    label={t('editMessage')}
                    onClick={handleEdit}
                  />
                )}
                {canManage && (
                  <TouchAction
                    isDestructive
                    icon={Trash}
                    label={t('deleteMessageTitle')}
                    onClick={onDelete}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 px-3 empty:hidden">
                <PluginSlotRenderer
                  slotId={PluginSlot.MESSAGE_ACTIONS}
                  props={pluginProps}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    );
  }
);

export { MessageTouchActions };
