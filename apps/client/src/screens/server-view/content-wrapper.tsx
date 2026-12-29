import { DmCallView } from '@/components/channel-view/dm-call-view';
import { TextChannel } from '@/components/channel-view/text';
import { VoiceChannel } from '@/components/channel-view/voice';
import { VoiceHeader } from '@/components/channel-view/voice/voice-header';
import { ContentHeader } from '@/components/content-header';
import { ContentHeaderTitle } from '@/components/content-header/content-header-title';
import { PluginPageIcon } from '@/components/plugin-page-icon';
import { PluginPageRenderer } from '@/components/plugin-page-renderer';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { ThreadContent } from '@/components/thread-sidebar/thread-content';
import { setSelectedThread } from '@/features/app/actions';
import { useSelectedThread } from '@/features/app/hooks';
import { useActiveCall } from '@/features/server/calls/hooks';
import { setSelectedChannelId } from '@/features/server/channels/actions';
import {
  useCurrentVoiceChannelId,
  useSelectedChannelId,
  useSelectedChannelType
} from '@/features/server/channels/hooks';
import { useActiveSidebarPluginPage } from '@/features/server/hooks';
import { useThreadsOpen } from '@/features/server/threads/hooks';
import { ChannelType, PluginSlot } from '@sharkord/shared';
import { MessageCircleMore, MessageSquareText } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SwipeHint } from './swipe-hint';

type TContentWrapperProps = {
  isDmMode: boolean;
  selectedDmChannelId?: number;
};

const ContentWrapper = memo(
  ({ isDmMode, selectedDmChannelId }: TContentWrapperProps) => {
    const { t } = useTranslation();
    const { t: tSidebar } = useTranslation('sidebar');
    const activeSidebarPluginPage = useActiveSidebarPluginPage();
    const selectedChannelId = useSelectedChannelId();
    const selectedChannelType = useSelectedChannelType();
    const currentVoiceChannelId = useCurrentVoiceChannelId();
    const activeCall = useActiveCall();
    const threadsOpen = useThreadsOpen();
    const selectedThread = useSelectedThread();
    const [dmChatViewChannelId, setDmChatViewChannelId] = useState<
      number | undefined
    >(undefined);

    const onCloseThread = useCallback(() => setSelectedThread(undefined), []);

    const activeDmCallChannelId =
      activeCall?.channelId ??
      (currentVoiceChannelId !== undefined &&
      currentVoiceChannelId === selectedDmChannelId
        ? currentVoiceChannelId
        : undefined);

    useEffect(() => {
      if (!selectedDmChannelId) {
        setDmChatViewChannelId(undefined);
        return;
      }

      const isInCall =
        currentVoiceChannelId === selectedDmChannelId ||
        activeCall?.channelId === selectedDmChannelId;

      if (!isInCall) {
        setDmChatViewChannelId(undefined);
      }
    }, [currentVoiceChannelId, activeCall?.channelId, selectedDmChannelId]);

    const onBackToChat = useCallback(() => {
      if (selectedDmChannelId !== undefined) {
        setDmChatViewChannelId(selectedDmChannelId);
      }
    }, [selectedDmChannelId]);

    const onShowCall = useCallback(() => {
      setDmChatViewChannelId(undefined);
    }, []);

    const isTextChannelBeingShown =
      !activeSidebarPluginPage &&
      !threadsOpen &&
      !isDmMode &&
      selectedChannelType === ChannelType.TEXT;

    useEffect(() => {
      if (!isTextChannelBeingShown) return;

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;

        setSelectedChannelId(undefined);
      };

      window.addEventListener('keydown', handleKeyDown);

      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isTextChannelBeingShown]);

    if (activeSidebarPluginPage) {
      const { pluginId, pageId, icon, label } = activeSidebarPluginPage;

      return (
        <>
          <ContentHeader>
            <ContentHeaderTitle
              icon={<PluginPageIcon pluginId={pluginId} icon={icon} />}
            >
              {label}
            </ContentHeaderTitle>
          </ContentHeader>
          <div className="flex-col gap-2 min-h-0 flex-1 w-full flex overflow-auto relative bg-background">
            <PluginPageRenderer pluginId={pluginId} pageId={pageId} />
          </div>
        </>
      );
    }

    let content;

    if (threadsOpen) {
      if (selectedThread) {
        content = (
          <ThreadContent
            key={selectedThread.parentMessageId}
            parentMessageId={selectedThread.parentMessageId}
            channelId={selectedThread.channelId}
            onClose={onCloseThread}
          />
        );
      } else {
        content = (
          <>
            <ContentHeader>
              <ContentHeaderTitle icon={<MessageSquareText />}>
                {tSidebar('threads')}
              </ContentHeaderTitle>
            </ContentHeader>
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              {t('selectThreadPrompt')}
            </div>
          </>
        );
      }

      return content;
    }

    if (isDmMode) {
      if (selectedDmChannelId) {
        const isInCall =
          currentVoiceChannelId === selectedDmChannelId ||
          activeDmCallChannelId === selectedDmChannelId;

        if (isInCall && dmChatViewChannelId !== selectedDmChannelId) {
          content = (
            <DmCallView
              key={selectedDmChannelId}
              channelId={selectedDmChannelId}
              onBackToChat={onBackToChat}
            />
          );
        } else {
          content = (
            <TextChannel
              key={selectedDmChannelId}
              channelId={selectedDmChannelId}
              onShowCall={isInCall ? onShowCall : undefined}
            />
          );
        }
      } else {
        content = (
          <>
            <ContentHeader>
              <ContentHeaderTitle icon={<MessageCircleMore />}>
                {tSidebar('directMessages')}
              </ContentHeaderTitle>
            </ContentHeader>
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              {t('selectDmPrompt')}
            </div>
          </>
        );
      }

      return content;
    }

    if (selectedChannelId) {
      if (selectedChannelType === ChannelType.TEXT) {
        content = (
          <TextChannel key={selectedChannelId} channelId={selectedChannelId} />
        );
      } else if (selectedChannelType === ChannelType.VOICE) {
        content = (
          <>
            <VoiceHeader channelId={selectedChannelId} />
            <VoiceChannel
              key={selectedChannelId}
              channelId={selectedChannelId}
            />
          </>
        );
      }
    } else {
      content = (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-auto">
          <PluginSlotRenderer
            slotId={PluginSlot.HOME_SCREEN}
            fallback={<SwipeHint />}
          />
        </div>
      );
    }

    return content;
  }
);

export { ContentWrapper };
