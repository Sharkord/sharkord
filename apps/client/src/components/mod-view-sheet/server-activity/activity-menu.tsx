import { setModViewOpen } from '@/features/app/actions';
import { navigationActions } from '@/features/server/plugins/navigation';
import type { TMessage } from '@sharkord/shared';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@sharkord/ui';
import { MessageSquareText } from 'lucide-react';
import { memo, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type TActivityMenuProps = {
  message: Pick<TMessage, 'id' | 'channelId' | 'parentMessageId'> | undefined;
  children: ReactNode;
};

export const ActivityMenu = memo(
  ({ message, children }: TActivityMenuProps) => {
    const { t } = useTranslation('settings');
    const handleJump = useCallback(() => {
      if (!message) return;

      setModViewOpen(false);
      navigationActions.jumpToMessage({
        channelId: message.channelId,
        messageId: message.id,
        parentMessageId: message.parentMessageId ?? undefined
      });
    }, [message]);

    if (!message) return children;

    return (
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div>{children}</div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={handleJump}>
            <MessageSquareText />
            {t('viewInChat')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  }
);
