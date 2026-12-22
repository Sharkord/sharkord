import { useCurrentVoiceChannelId } from '@/features/server/channels/hooks';
import {
  useDesktopConnectionState,
  useTotalHasUnreadMentions,
  useTotalUnreadCount
} from '@/features/server/hooks';
import { leaveVoice } from '@/features/server/voice/actions';
import { onMobileAppEvent, sendToMobileApp } from '@/helpers/mobile-app';
import { MobileAppEvent } from '@sharkord/shared';
import { memo, useEffect } from 'react';

const MobileController = memo(() => {
  const unreadCount = useTotalUnreadCount();
  const hasUnreadMentions = useTotalHasUnreadMentions();
  const connectionState = useDesktopConnectionState();
  const currentVoiceChannelId = useCurrentVoiceChannelId();

  const isInVoice = currentVoiceChannelId !== undefined;

  useEffect(() => {
    sendToMobileApp({
      type: 'unread',
      count: unreadCount,
      mentioned: hasUnreadMentions
    });
  }, [unreadCount, hasUnreadMentions]);

  useEffect(() => {
    sendToMobileApp({ type: 'connection', state: connectionState });
  }, [connectionState]);

  useEffect(() => {
    sendToMobileApp({ type: 'voice-active', active: isInVoice });
  }, [isInVoice]);

  useEffect(
    () =>
      onMobileAppEvent(MobileAppEvent.LEAVE_VOICE, () => {
        leaveVoice({ reason: 'mobile_app' });
      }),
    []
  );

  return null;
});

export { MobileController };
