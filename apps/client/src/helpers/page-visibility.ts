import { MobileAppEvent } from '@sharkord/shared';
import { isMobileApp, onMobileAppEvent } from './mobile-app';

let isHiddenByMobileApp = false;

if (isMobileApp()) {
  onMobileAppEvent(MobileAppEvent.HIDDEN_CHANGED, (isHidden) => {
    isHiddenByMobileApp = isHidden;
  });
}

const isPageHidden = () => document.hidden || isHiddenByMobileApp;

const onPageVisibilityChange = (listener: () => void) => {
  document.addEventListener('visibilitychange', listener);

  const unsubscribe = onMobileAppEvent(MobileAppEvent.HIDDEN_CHANGED, listener);

  return () => {
    document.removeEventListener('visibilitychange', listener);
    unsubscribe();
  };
};

export { isPageHidden, onPageVisibilityChange };
