import { ContentHeader } from '@/components/content-header';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { toggleChannelMuted } from '@/features/app/actions';
import { useIsChannelMuted } from '@/features/app/hooks';
import { startCall } from '@/features/server/calls/actions';
import { useActiveCall, usePendingCalls } from '@/features/server/calls/hooks';
import {
  useChannelById,
  useCurrentVoiceChannelId
} from '@/features/server/channels/hooks';
import { useDirectMessageByChannelId } from '@/features/server/dms/hooks';
import { usePluginMetadata } from '@/features/server/plugins/hooks';
import { useUserById } from '@/features/server/users/hooks';
import {
  ChannelType,
  getTrpcError,
  PluginSlot,
  type TCallType
} from '@sharkord/shared';
import { IconButton, Tooltip } from '@sharkord/ui';
import {
  BellOff,
  Hash,
  MessageCircleMore,
  Phone,
  PhoneCall,
  Video,
  Volume2,
  X
} from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PinnedMessagesPopover } from './pinned-messages-popover';

type TTextTopbarProps = {
  onScrollToMessage: (messageId: number) => Promise<void>;
  channelId: number;
  onClose?: () => void;
  onShowCall?: () => void;
};

const TextTopbar = memo(
  ({ onScrollToMessage, channelId, onClose, onShowCall }: TTextTopbarProps) => {
    const { t } = useTranslation();
    const channel = useChannelById(channelId);
    const isMuted = useIsChannelMuted(channelId);
    const directMessage = useDirectMessageByChannelId(channelId);
    const dmUser = useUserById(directMessage?.userId ?? null);
    const dmPlugin = usePluginMetadata(directMessage?.pluginId);
    const currentVoiceChannelId = useCurrentVoiceChannelId();
    const pendingCalls = usePendingCalls();
    const activeCall = useActiveCall();
    const [startingCallType, setStartingCallType] = useState<
      TCallType | undefined
    >(undefined);

    const isInThisCall =
      currentVoiceChannelId === channelId ||
      activeCall?.channelId === channelId;
    const hasOngoingCall =
      pendingCalls.length > 0 ||
      !!activeCall ||
      currentVoiceChannelId !== undefined;

    const audioCallDisabled = hasOngoingCall || startingCallType !== undefined;
    const canCall = Boolean(channel?.isDm && directMessage?.userId);

    const onUnmuteClick = useCallback(() => {
      toggleChannelMuted(channelId);
    }, [channelId]);

    const onStartCall = useCallback(
      async (type: TCallType) => {
        setStartingCallType(type);

        try {
          await startCall(channelId, type);
        } catch (error) {
          toast.error(getTrpcError(error, t('failedStartCall')));
        } finally {
          setStartingCallType(undefined);
        }
      },
      [channelId, t]
    );

    const onStartVoiceCall = useCallback(() => {
      void onStartCall('voice');
    }, [onStartCall]);

    const onStartVideoCall = useCallback(() => {
      void onStartCall('video');
    }, [onStartCall]);

    const pluginProps = useMemo(() => ({ channelId }), [channelId]);

    let Icon = Hash;
    let name = channel?.name;
    let topic = channel?.topic;

    if (channel?.isDm) {
      Icon = MessageCircleMore;
      name = dmUser?.name ?? dmPlugin?.name ?? t('directMessage');
      topic = null;
    } else if (channel?.type === ChannelType.VOICE) {
      Icon = Volume2;
    }

    const actions = (
      <>
        <PluginSlotRenderer
          slotId={PluginSlot.CHANNEL_HEADER}
          props={pluginProps}
        />
        {isMuted && (
          <Tooltip content={t('channelMutedTooltip')}>
            <IconButton
              icon={BellOff}
              size="sm"
              variant="ghost"
              onClick={onUnmuteClick}
            />
          </Tooltip>
        )}
        {onShowCall && isInThisCall && (
          <Tooltip content={t('returnToCall')}>
            <IconButton
              icon={PhoneCall}
              size="sm"
              variant="primary"
              onClick={onShowCall}
              aria-label={t('returnToCall')}
            />
          </Tooltip>
        )}
        {canCall && !isInThisCall && (
          <>
            <Tooltip content={t('startVoiceCall')}>
              <IconButton
                icon={Phone}
                size="sm"
                variant="ghost"
                onClick={onStartVoiceCall}
                disabled={audioCallDisabled}
                aria-label={t('startVoiceCall')}
              />
            </Tooltip>
            <Tooltip content={t('startVideoCall')}>
              <IconButton
                icon={Video}
                size="sm"
                variant="ghost"
                onClick={onStartVideoCall}
                disabled={audioCallDisabled}
                aria-label={t('startVideoCall')}
              />
            </Tooltip>
          </>
        )}
        <PinnedMessagesPopover onScrollToMessage={onScrollToMessage} />
        {onClose && (
          <IconButton onClick={onClose} icon={X} variant="ghost" size="sm" />
        )}
      </>
    );

    return (
      <ContentHeader actions={actions}>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-bold md:max-w-40 md:shrink-0">
          {name}
        </span>
        {topic && (
          <span className="truncate text-xs text-muted-foreground max-md:hidden">
            {topic}
          </span>
        )}
      </ContentHeader>
    );
  }
);

export { TextTopbar };
