import type { TMobileAppEventDetails } from '@sharkord/shared';
import type { WebView } from 'react-native-webview';

const webViews = new Map<string, WebView<object>>();

export const setServerWebView = (
  serverId: string,
  webView: WebView<object> | null
) => {
  if (webView) {
    webViews.set(serverId, webView);
  } else {
    webViews.delete(serverId);
  }
};

export const dispatchToServer = <T extends keyof TMobileAppEventDetails>(
  serverId: string,
  type: T,
  detail: TMobileAppEventDetails[T]
) => {
  const webView = webViews.get(serverId);

  if (!webView) return;

  const init = JSON.stringify({ detail });

  webView.injectJavaScript(
    `window.dispatchEvent(new CustomEvent('${type}', ${init})); true;`
  );
};
