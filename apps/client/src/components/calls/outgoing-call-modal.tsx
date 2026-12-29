import { UserAvatar } from '@/components/user-avatar';
import { cancelCall } from '@/features/server/calls/actions';
import { SoundType } from '@/features/server/types';
import { useUserById } from '@/features/server/users/hooks';
import { playSound } from '@/helpers/sounds';
import { getTrpcError, type TCall } from '@sharkord/shared';
import { Button } from '@sharkord/ui';
import { PhoneOff } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TOutgoingCallModalProps = {
  call: TCall;
};

const OutgoingCallModal = memo(({ call }: TOutgoingCallModalProps) => {
  const { t } = useTranslation();
  const callee = useUserById(call.calleeId);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    playSound(SoundType.OUTGOING_CALL);
  }, []);

  const onCancel = useCallback(async () => {
    setCancelling(true);

    try {
      await cancelCall(call.channelId);
    } catch (error) {
      toast.error(getTrpcError(error, t('failedCancelCall')));
      setCancelling(false);
    }
  }, [call.channelId, t]);

  const calleeName = callee?.name ?? t('unknownUser');

  return (
    <div
      className="fixed left-1/2 top-4 z-[100] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl border border-border bg-card p-4 shadow-2xl"
      role="dialog"
      aria-modal="false"
      aria-label={t('callingUser', { name: calleeName })}
    >
      <div className="flex items-center gap-3">
        <div className="relative">
          <UserAvatar
            userId={call.calleeId}
            className="size-10"
            showStatusBadge={false}
          />
          <span className="absolute -inset-1 -z-10 animate-ping rounded-full bg-primary/20" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{calleeName}</p>
          <p className="text-xs text-muted-foreground">
            {t('callingUser', { name: calleeName })}
          </p>
        </div>
        <Button
          variant="destructive"
          size="sm"
          onClick={onCancel}
          disabled={cancelling}
        >
          <PhoneOff className="size-4" />
          {t('cancelCall')}
        </Button>
      </div>
    </div>
  );
});

export { OutgoingCallModal };
