import { useModViewOpen } from '@/features/app/hooks';
import { useDialogInfo } from '@/features/dialogs/hooks';
import { useServerScreenInfo } from '@/features/server-screens/hooks';
import { onMobileAppEvent, sendToMobileApp } from '@/helpers/mobile-app';
import { MobileAppEvent } from '@sharkord/shared';
import { useCallback, useEffect } from 'react';

type TMobileServerList = {
  isChannelListOpen: boolean;
  onOpenChannelList: () => void;
  onCloseChannelList: () => void;
  onBack: () => boolean;
};

const pressEscape = (bubbles: boolean) => {
  const isUnhandled = document.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles,
      cancelable: true
    })
  );

  return !isUnhandled;
};

export const useMobileServerList = ({
  isChannelListOpen,
  onOpenChannelList,
  onCloseChannelList,
  onBack
}: TMobileServerList) => {
  const { isOpen: isScreenOpen } = useServerScreenInfo();
  const { isOpen: isDialogOpen, closing: isDialogClosing } = useDialogInfo();
  const { isOpen: isModViewOpen } = useModViewOpen();

  const isCovered =
    isScreenOpen || isModViewOpen || (isDialogOpen && !isDialogClosing);

  const handleBack = useCallback(() => {
    if (isCovered) {
      pressEscape(true);

      return;
    }

    if (pressEscape(false) || onBack()) return;

    sendToMobileApp({ type: 'leave-app' });
  }, [isCovered, onBack]);

  useEffect(() => {
    sendToMobileApp({
      type: 'server-list',
      visible: isChannelListOpen && !isCovered,
      covered: isCovered
    });
  }, [isChannelListOpen, isCovered]);

  useEffect(
    () => () => {
      sendToMobileApp({ type: 'server-list', visible: null, covered: false });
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

  useEffect(
    () => onMobileAppEvent(MobileAppEvent.BACK, handleBack),
    [handleBack]
  );
};
