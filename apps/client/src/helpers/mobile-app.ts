import {
  getMobileAppVersion,
  MOBILE_BRIDGE_VERSION,
  type TMobileAppEventDetails,
  type TMobileClientMessage
} from '@sharkord/shared';

const postToMobileApp = (message: TMobileClientMessage) => {
  if (!window.ReactNativeWebView) return;

  window.ReactNativeWebView.postMessage(JSON.stringify(message));
};

const connectMobileApp = () => {
  if (typeof window === 'undefined' || !window.ReactNativeWebView) {
    return undefined;
  }

  const appVersion = getMobileAppVersion(navigator.userAgent);

  postToMobileApp({ type: 'connect', version: MOBILE_BRIDGE_VERSION });

  return appVersion;
};

const mobileAppVersion = connectMobileApp();

const getMobileAppBridgeVersion = () => mobileAppVersion;

const isMobileApp = () => mobileAppVersion !== undefined;

const isMobileAppConnected = () => mobileAppVersion === MOBILE_BRIDGE_VERSION;

const sendToMobileApp = (message: TMobileClientMessage) => {
  if (!isMobileAppConnected()) return;

  postToMobileApp(message);
};

const onMobileAppEvent = <T extends keyof TMobileAppEventDetails>(
  type: T,
  listener: (detail: TMobileAppEventDetails[T]) => void
) => {
  if (!isMobileAppConnected()) {
    return () => {};
  }

  const handler = (event: Event) => {
    const { detail } = event as CustomEvent<TMobileAppEventDetails[T]>;

    listener(detail);
  };

  window.addEventListener(type, handler);

  return () => {
    window.removeEventListener(type, handler);
  };
};

export {
  getMobileAppBridgeVersion,
  isMobileApp,
  isMobileAppConnected,
  onMobileAppEvent,
  sendToMobileApp
};
