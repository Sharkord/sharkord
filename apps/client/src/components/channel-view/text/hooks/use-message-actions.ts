import { useRecentEmojis } from '@/components/emoji-picker/use-recent-emojis';
import {
  withoutShadowedEmojis,
  type TEmojiItem
} from '@/components/tiptap-input/helpers';
import { openThreadSidebar } from '@/features/app/actions';
import { useIsShiftHeld } from '@/features/app/hooks';
import { requestConfirmation } from '@/features/dialogs/actions';
import { useCustomEmojis } from '@/features/server/emojis/hooks';
import { getTRPCClient } from '@/lib/trpc';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TUseMessageActionsOptions = {
  messageId: number;
  channelId: number;
  isPinned?: boolean;
  onActionDone?: () => void;
};

const useMessageActions = ({
  messageId,
  channelId,
  isPinned,
  onActionDone
}: TUseMessageActionsOptions) => {
  const { t } = useTranslation();
  const { recentEmojis } = useRecentEmojis();
  const customEmojis = useCustomEmojis();
  const isShiftHeld = useIsShiftHeld();

  const reachableEmojis = useMemo(
    () => withoutShadowedEmojis(recentEmojis, customEmojis),
    [recentEmojis, customEmojis]
  );

  const onDelete = useCallback(async () => {
    onActionDone?.();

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

  const onReact = useCallback(
    async (emoji: TEmojiItem) => {
      onActionDone?.();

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

  const onReplyInThread = useCallback(() => {
    onActionDone?.();
    openThreadSidebar(messageId, channelId);
  }, [onActionDone, messageId, channelId]);

  const onTogglePin = useCallback(async () => {
    onActionDone?.();

    const trpc = getTRPCClient();

    try {
      await trpc.messages.setPinned.mutate({ messageId, pinned: !isPinned });

      toast.success(t('messagePinToggled'));
    } catch (error) {
      toast.error(t('failedTogglePin'));

      console.error('Error toggling pin status:', error);
    }
  }, [onActionDone, messageId, isPinned, t]);

  return {
    recentEmojis: reachableEmojis,
    isShiftHeld,
    onDelete,
    onReact,
    onReplyInThread,
    onTogglePin
  };
};

export { useMessageActions };
