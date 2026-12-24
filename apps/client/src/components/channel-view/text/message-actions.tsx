import { EmojiPicker } from '@/components/emoji-picker';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { Protect } from '@/components/protect';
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
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMessageActions } from './hooks/use-message-actions';
import { QuickReactionButton } from './quick-reaction-button';

const MAX_QUICK_EMOJIS = 4;

type TMessageActionsProps = {
  messageId: number;
  channelId: number;
  onEdit: () => void;
  onReply?: () => void;
  canManage: boolean;
  editable: boolean;
  parentMessageId?: number;
  isPinned?: boolean;
};

const MessageActions = memo(
  ({
    onEdit,
    messageId,
    channelId,
    canManage,
    editable,
    parentMessageId,
    isPinned,
    onReply
  }: TMessageActionsProps) => {
    const { t } = useTranslation();
    const {
      recentEmojis,
      isShiftHeld,
      onDelete,
      onReact,
      onReplyInThread,
      onTogglePin
    } = useMessageActions({ messageId, channelId, isPinned });

    const recentEmojisToShow = useMemo(
      () => recentEmojis.slice(0, MAX_QUICK_EMOJIS),
      [recentEmojis]
    );

    const pluginProps = useMemo(
      () => ({ messageId, channelId, parentMessageId, pinned: isPinned }),
      [messageId, channelId, parentMessageId, isPinned]
    );

    return (
      <div className="gap-1 absolute right-0 -top-6 z-10 hidden group-hover:flex [&:has([data-state=open])]:flex items-center space-x-1 rounded-lg shadow-lg border border-border p-2 transition-all bg-background">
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
            onClick={onReplyInThread}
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
              onClick={onDelete}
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
              onClick={onTogglePin}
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
                onSelect={onReact}
              />
            ))}

            <EmojiPicker onEmojiSelect={onReact}>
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
