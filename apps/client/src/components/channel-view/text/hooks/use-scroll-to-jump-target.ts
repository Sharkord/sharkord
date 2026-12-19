import { setMessageJumpTarget } from '@/features/app/actions';
import { useMessageJumpTarget } from '@/features/app/hooks';
import { getTrpcError } from '@sharkord/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

const DEFAULT_HIGHLIGHT_TIME = 8000;

const useScrollToJumpTarget = (
  channelId: number,
  parentMessageId: number | undefined,
  loading: boolean,
  scrollToMessage: (messageId: number, highlightTime?: number) => Promise<void>
) => {
  const { t } = useTranslation('common');
  const messageJumpTarget = useMessageJumpTarget();
  const lastJump = useRef<typeof messageJumpTarget>(undefined);

  useEffect(() => {
    if (
      loading ||
      !messageJumpTarget ||
      messageJumpTarget.channelId !== channelId ||
      messageJumpTarget.parentMessageId !== parentMessageId ||
      lastJump.current === messageJumpTarget
    ) {
      return;
    }

    // consume this request before fetching so a slow jump cannot clear a newer one
    lastJump.current = messageJumpTarget;
    setMessageJumpTarget(undefined);

    const jump = scrollToMessage(
      messageJumpTarget.messageId,
      messageJumpTarget.highlightTime ?? DEFAULT_HIGHLIGHT_TIME
    );

    jump.catch((error) => {
      toast.error(getTrpcError(error, t('failedLoadParentMessage')));
    });
  }, [
    channelId,
    parentMessageId,
    loading,
    scrollToMessage,
    messageJumpTarget,
    t
  ]);
};

export { useScrollToJumpTarget };
