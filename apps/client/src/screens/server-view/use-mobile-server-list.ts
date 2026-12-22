import { onMobileAppEvent, sendToMobileApp } from '@/helpers/mobile-app';
import { MobileAppEvent } from '@sharkord/shared';
import { useEffect } from 'react';

type TMobileServerList = {
  isChannelListOpen: boolean;
  onOpenChannelList: () => void;
  onCloseChannelList: () => void;
};

export const useMobileServerList = ({
  isChannelListOpen,
  onOpenChannelList,
  onCloseChannelList
}: TMobileServerList) => {
  useEffect(() => {
    sendToMobileApp({ type: 'server-list', visible: isChannelListOpen });
  }, [isChannelListOpen]);

  useEffect(
    () => () => {
      sendToMobileApp({ type: 'server-list', visible: null });
    },
    []
  );

  useEffect(
    () => onMobileAppEvent(MobileAppEvent.OPEN_CHANNEL_LIST, onOpenChannelList),
    [onOpenChannelList]
  );

  useEffect(
    () =>
      onMobileAppEvent(MobileAppEvent.CLOSE_CHANNEL_LIST, onCloseChannelList),
    [onCloseChannelList]
  );
};
