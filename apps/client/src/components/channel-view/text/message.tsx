import { PluginMenu } from '@/components/context-menus/plugin-menu';
import { usePluginMenu } from '@/components/context-menus/use-plugin-menu';
import { useCan } from '@/features/server/hooks';
import {
  useIsOwnUser,
  useOwnUserId,
  useOwnUserRoleIds
} from '@/features/server/users/hooks';
import { useLongPress } from '@/hooks/use-long-press';
import { cn } from '@/lib/utils';
import {
  hasMention,
  Permission,
  PluginSlot,
  TestId,
  type TJoinedMessage
} from '@sharkord/shared';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTouchOutside } from './hooks/use-touch-outside';
import { MessageActions } from './message-actions';
import { MessageEditInline } from './message-edit-inline';
import { MessageRenderer } from './renderer';
import { ThreadRepliesButton } from './thread-replies-button';

// to not trigger re-renders for messages without repliers
const NO_REPLY_USER_IDS: number[] = [];

type TMessageProps = {
  message: TJoinedMessage;
  disableActions?: boolean;
  disableFiles?: boolean;
  disableReactions?: boolean;
  onReplyMessageSelect?: (message: TJoinedMessage) => void;
  isInlineReplyTarget?: boolean;
  isActiveThread?: boolean;
  editingMessageId?: number;
  onEditComplete?: () => void;
};

const Message = memo(
  ({
    message,
    disableActions,
    disableFiles,
    disableReactions,
    onReplyMessageSelect,
    isInlineReplyTarget,
    isActiveThread,
    editingMessageId,
    onEditComplete
  }: TMessageProps) => {
    const [isPencilEditing, setIsPencilEditing] = useState(false);
    const [isHovered, setIsHovered] = useState(false);
    const [isTouchOpen, setIsTouchOpen] = useState(false);
    const messageRef = useRef<HTMLDivElement>(null);
    const isEditing = isPencilEditing || editingMessageId === message.id;
    const isFromOwnUser = useIsOwnUser(message.userId);
    const can = useCan();
    const ownUserId = useOwnUserId();
    const ownRoleIds = useOwnUserRoleIds();

    const canManage = useMemo(
      () => can(Permission.MANAGE_MESSAGES) || isFromOwnUser,
      [can, isFromOwnUser]
    );

    const isMentioned = useMemo(
      () => hasMention(message.content, ownUserId, ownRoleIds),
      [message.content, ownUserId, ownRoleIds]
    );

    const isThreadReply = !!message.parentMessageId;
    const replyCount = message.replyCount ?? 0;

    const closeTouchActions = useCallback(() => setIsTouchOpen(false), []);

    const handleEdit = useCallback(() => {
      closeTouchActions();
      setIsPencilEditing(true);
    }, [closeTouchActions]);

    const handleReply = useCallback(() => {
      closeTouchActions();
      onReplyMessageSelect?.(message);
    }, [closeTouchActions, onReplyMessageSelect, message]);

    const handleMouseEnter = useCallback(() => setIsHovered(true), []);

    const handleMouseLeave = useCallback(
      (event: React.MouseEvent<HTMLDivElement>) => {
        if (event.currentTarget.querySelector('[data-state="open"]')) return;

        setIsHovered(false);
      },
      []
    );

    const target = useMemo(
      () => ({ messageId: message.id, channelId: message.channelId }),
      [message.id, message.channelId]
    );

    const menu = usePluginMenu(PluginSlot.MESSAGE_CONTEXT_MENU, target);

    const handleLongPress = useCallback(() => setIsTouchOpen(true), []);

    const longPressHandlers = useLongPress(handleLongPress);

    useTouchOutside(messageRef, isTouchOpen, closeTouchActions);

    const handleContextMenu = useCallback(
      (event: React.MouseEvent<HTMLDivElement>) => {
        if (isTouchOpen) {
          event.preventDefault();
        }
      },
      [isTouchOpen]
    );

    const handleEditBlur = useCallback(() => {
      setIsPencilEditing(false);

      if (editingMessageId === message.id) {
        onEditComplete?.();
      }
    }, [editingMessageId, message.id, onEditComplete]);

    return (
      <PluginMenu menu={menu}>
        <div
          className={cn(
            'min-w-0 flex-1 ml-1 relative hover:bg-secondary/50 rounded-md px-1 py-0.5 group',
            isActiveThread && 'bg-primary/10',
            isMentioned && 'border-primary bg-primary/5',
            isInlineReplyTarget && 'ring-1 ring-primary/50 bg-primary/10',
            isTouchOpen && 'select-none [-webkit-touch-callout:none]'
          )}
          data-testid={TestId.MESSAGE_ITEM}
          data-message-id={message.id}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onContextMenu={handleContextMenu}
          ref={messageRef}
          {...longPressHandlers}
        >
          {!isEditing ? (
            <>
              <MessageRenderer
                message={message}
                disableFiles={disableFiles}
                disableReactions={disableReactions}
              />
              {!isThreadReply && replyCount > 0 && (
                <ThreadRepliesButton
                  messageId={message.id}
                  channelId={message.channelId}
                  replyCount={replyCount}
                  replyUserIds={message.replyUserIds ?? NO_REPLY_USER_IDS}
                />
              )}
              {!disableActions && (isHovered || isTouchOpen) && (
                <MessageActions
                  isTouchOpen={isTouchOpen}
                  onEdit={handleEdit}
                  canManage={canManage}
                  messageId={message.id}
                  channelId={message.channelId}
                  editable={message.editable ?? false}
                  isPinned={message.pinned ?? false}
                  disablePin={!!message.parentMessageId}
                  isThreadReply={isThreadReply}
                  onReply={handleReply}
                  onActionDone={closeTouchActions}
                />
              )}
            </>
          ) : (
            <MessageEditInline message={message} onBlur={handleEditBlur} />
          )}
        </div>
      </PluginMenu>
    );
  }
);

export { Message };
