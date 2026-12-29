import { UserAvatar } from '@/components/user-avatar';
import { acceptCall, declineCall } from '@/features/server/calls/actions';
import { SoundType } from '@/features/server/types';
import { useUserById } from '@/features/server/users/hooks';
import { playSound } from '@/helpers/sounds';
import { getTrpcError, type TCall } from '@sharkord/shared';
import { Button } from '@sharkord/ui';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TIncomingCallModalProps = {
  call: TCall;
};

const IncomingCallModal = memo(({ call }: TIncomingCallModalProps) => {
  const { t } = useTranslation();
  const caller = useUserById(call.callerId);
  const [accepting, setAccepting] = useState(false);
  const [declining, setDeclining] = useState(false);

  useEffect(() => {
    playSound(SoundType.INCOMING_CALL);

    const interval = setInterval(() => {
      playSound(SoundType.INCOMING_CALL);
    }, 3_000);

    return () => clearInterval(interval);
  }, []);

  const onAccept = useCallback(async () => {
    setAccepting(true);

    try {
      await acceptCall(call.channelId);
    } catch (error) {
      toast.error(getTrpcError(error, t('failedAcceptCall')));
      setAccepting(false);
    }
  }, [call.channelId, t]);

  const onDecline = useCallback(async () => {
    setDeclining(true);

    try {
      await declineCall(call.channelId);
    } catch (error) {
      toast.error(getTrpcError(error, t('failedDeclineCall')));
      setDeclining(false);
    }
  }, [call.channelId, t]);

  const busy = accepting || declining;
  const callerName = caller?.name ?? t('unknownUser');
  const isVideo = call.type === 'video';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isVideo ? t('incomingVideoCall') : t('incomingCall')}
    >
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex flex-col items-center gap-3 text-center">
          <UserAvatar
            userId={call.callerId}
            className="size-20"
            showStatusBadge={false}
          />
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {isVideo ? (
              <Video className="size-3.5" />
            ) : (
              <Phone className="size-3.5" />
            )}
            {isVideo ? t('incomingVideoCall') : t('incomingCall')}
          </div>
          <p className="text-lg font-semibold">{callerName}</p>
          <p className="text-sm text-muted-foreground">
            {isVideo
              ? t('incomingVideoCallFrom', { name: callerName })
              : t('incomingCallFrom', { name: callerName })}
          </p>
          <div className="mt-3 flex w-full gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={onDecline}
              disabled={busy}
            >
              <PhoneOff className="size-4" />
              {t('declineCall')}
            </Button>
            <Button className="flex-1" onClick={onAccept} disabled={busy}>
              <Phone className="size-4" />
              {t('acceptCall')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
});

export { IncomingCallModal };
