import { VoiceChannel } from '@/components/channel-view/voice';
import { ContentHeader } from '@/components/content-header';
import { ContentHeaderTitle } from '@/components/content-header/content-header-title';
import { endCall } from '@/features/server/calls/actions';
import { useActiveCall } from '@/features/server/calls/hooks';
import { useCurrentVoiceChannelId } from '@/features/server/channels/hooks';
import { useDirectMessageByChannelId } from '@/features/server/dms/hooks';
import { useVoiceUsersByChannelId } from '@/features/server/hooks';
import { usePluginMetadata } from '@/features/server/plugins/hooks';
import { useUserById } from '@/features/server/users/hooks';
import { getTrpcError } from '@sharkord/shared';
import { IconButton, Tooltip } from '@sharkord/ui';
import { MessageSquareText, Phone, PhoneOff, Video } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TDmCallViewProps = {
  channelId: number;
  onBackToChat: () => void;
};

const DmCallView = memo(({ channelId, onBackToChat }: TDmCallViewProps) => {
  const { t } = useTranslation();
  const directMessage = useDirectMessageByChannelId(channelId);
  const dmUser = useUserById(directMessage?.userId ?? null);
  const dmPlugin = usePluginMetadata(directMessage?.pluginId);
  const activeCall = useActiveCall();
  const currentVoiceChannelId = useCurrentVoiceChannelId();
  const voiceUsers = useVoiceUsersByChannelId(channelId);
  const [ending, setEnding] = useState(false);

  const onEndCall = useCallback(async () => {
    setEnding(true);

    try {
      await endCall(channelId);
    } catch (error) {
      toast.error(getTrpcError(error, t('failedEndCall')));
      setEnding(false);
    }
  }, [channelId, t]);

  const name =
    dmUser?.name ??
    dmPlugin?.name ??
    directMessage?.pluginId ??
    t('directMessage');

  const isVideo = activeCall?.type === 'video';
  const showEndCall =
    currentVoiceChannelId !== channelId || voiceUsers.length === 0;

  const actions = (
    <>
      {showEndCall && (
        <Tooltip content={t('endCall')}>
          <IconButton
            icon={PhoneOff}
            variant="destructive"
            size="sm"
            onClick={onEndCall}
            disabled={ending}
            aria-label={t('endCall')}
          />
        </Tooltip>
      )}
      <Tooltip content={t('backToConversation')}>
        <IconButton
          icon={MessageSquareText}
          variant="ghost"
          size="sm"
          onClick={onBackToChat}
          aria-label={t('backToConversation')}
        />
      </Tooltip>
    </>
  );

  return (
    <>
      <ContentHeader actions={actions}>
        <ContentHeaderTitle icon={isVideo ? <Video /> : <Phone />}>
          {name}
        </ContentHeaderTitle>
      </ContentHeader>
      <VoiceChannel channelId={channelId} />
    </>
  );
});

export { DmCallView };
