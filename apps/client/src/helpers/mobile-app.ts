import {
  MOBILE_USER_AGENT,
  type TMobileAppEventDetails,
  type TMobileClientMessage
} from '@sharkord/shared';

const isMobileApp = () =>
  typeof window !== 'undefined' &&
  window.ReactNativeWebView !== undefined &&
  navigator.userAgent.includes(`${MOBILE_USER_AGENT}/`);

const sendToMobileApp = (message: TMobileClientMessage) => {
  if (!isMobileApp() || !window.ReactNativeWebView) return;

  window.ReactNativeWebView.postMessage(JSON.stringify(message));
};

const onMobileAppEvent = <T extends keyof TMobileAppEventDetails>(
  type: T,
  listener: (detail: TMobileAppEventDetails[T]) => void
) => {
  const handler = (event: Event) => {
    const { detail } = event as CustomEvent<TMobileAppEventDetails[T]>;

    listener(detail);
  };

  window.addEventListener(type, handler);

  return () => {
    window.removeEventListener(type, handler);
  };
};

export { isMobileApp, onMobileAppEvent, sendToMobileApp };
