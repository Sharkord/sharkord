import { getNavigation, getOrigin, isOidcUrl } from '@/helpers/navigation';
import { openLink } from '@/helpers/open-link';
import { PAGE_GAP_SCRIPT, parsePageMessage } from '@/helpers/page-messages';
import type { TMobileServer } from '@/helpers/server-store';
import { dispatchToServer, setServerWebView } from '@/helpers/server-webviews';
import { colors } from '@/theme';
import {
  getMobileUserAgent,
  MOBILE_BRIDGE_VERSION,
  MOBILE_SERVER_LIST_WIDTH,
  MobileAppEvent,
  type TDesktopConnectionState,
  type TDesktopUnreadState
} from '@sharkord/shared';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  StyleSheet
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  WebView,
  type WebViewMessageEvent,
  type WebViewNavigation
} from 'react-native-webview';
import type {
  WebViewHttpErrorEvent,
  WebViewOpenWindowEvent
} from 'react-native-webview/lib/WebViewTypes';
import { SharkordNative } from '../../../modules/sharkord-native';
import { LoadError } from './load-error';

const ANY_ORIGIN = ['*'];

type TServerViewProps = {
  server: TMobileServer;
  isVisible: boolean;
  isAppHidden: boolean;
  isBesideRail: boolean;
  onConnect: (serverId: string, clientVersion: number) => void;
  onInCallChange: (serverId: string, isInCall: boolean) => void;
  onUnreadChange: (serverId: string, unread: TDesktopUnreadState) => void;
  onServerListChange: (
    serverId: string,
    isVisible: boolean | null,
    isCovered: boolean
  ) => void;
  onConnectionChange: (
    serverId: string,
    state: TDesktopConnectionState | 'error'
  ) => void;
  onLeaveApp: (serverId: string) => void;
  onReset: (serverId: string) => void;
};

export const ServerView = memo(
  ({
    server,
    isVisible,
    isAppHidden,
    isBesideRail,
    onConnect,
    onInCallChange,
    onUnreadChange,
    onServerListChange,
    onConnectionChange,
    onLeaveApp,
    onReset
  }: TServerViewProps) => {
    const { id, name, url } = server;
    const { top } = useSafeAreaInsets();
    const isHidden = isAppHidden || !isVisible;
    const isSigningInRef = useRef(false);
    const [isLoading, setIsLoading] = useState(true);
    const [hasFailed, setHasFailed] = useState(false);

    const handleRef = useCallback(
      (webView: WebView<object> | null) => {
        setServerWebView(id, webView);
      },
      [id]
    );

    useEffect(() => {
      dispatchToServer(id, MobileAppEvent.HIDDEN_CHANGED, isHidden);
    }, [id, isHidden]);

    useEffect(
      () => () => {
        onReset(id);
      },
      [id, onReset]
    );

    const handleLoadStart = useCallback(() => {
      onReset(id);
    }, [id, onReset]);

    const handleLoadEnd = useCallback(() => {
      setIsLoading(false);
      dispatchToServer(id, MobileAppEvent.HIDDEN_CHANGED, isHidden);
    }, [id, isHidden]);

    const handleFailure = useCallback(() => {
      setHasFailed(true);
      onReset(id);
      onConnectionChange(id, 'error');
    }, [id, onConnectionChange, onReset]);

    const handleHttpError = useCallback(
      ({ nativeEvent }: WebViewHttpErrorEvent) => {
        if (nativeEvent.statusCode >= 500) {
          handleFailure();
        }
      },
      [handleFailure]
    );

    const handleRenderProcessGone = useCallback(() => {
      SharkordNative.addVoiceLog('page: process died');
      handleFailure();
    }, [handleFailure]);

    const handleRetry = useCallback(() => {
      setIsLoading(true);
      setHasFailed(false);
    }, []);

    const handleShouldStartLoad = useCallback(
      ({ url: target }: WebViewNavigation) => {
        const navigation = getNavigation(target, url, isSigningInRef.current);

        if (navigation !== 'load') {
          openLink(target);

          return false;
        }

        if (getOrigin(target) === url) {
          isSigningInRef.current = isOidcUrl(target, url);
        }

        return true;
      },
      [url]
    );

    const handleOpenWindow = useCallback(
      ({ nativeEvent }: WebViewOpenWindowEvent) => {
        openLink(nativeEvent.targetUrl);
      },
      []
    );

    const handleMessage = useCallback(
      ({ nativeEvent }: WebViewMessageEvent) => {
        if (getOrigin(nativeEvent.url) !== url) return;

        const message = parsePageMessage(nativeEvent.data);

        if (!message) return;

        switch (message.type) {
          case 'connect':
            onConnect(id, message.version);
            break;
          case 'voice-active':
            onInCallChange(id, message.active);
            break;
          case 'unread':
            onUnreadChange(id, {
              count: message.count,
              mentioned: message.mentioned
            });
            break;
          case 'connection':
            SharkordNative.addVoiceLog(`page: ${message.state}`);
            onConnectionChange(id, message.state);
            break;
          case 'page-gap':
            SharkordNative.addVoiceLog(`PAGE GAP ${message.seconds}s`);
            break;
          case 'server-list':
            onServerListChange(id, message.visible, message.covered);
            break;
          case 'leave-app':
            onLeaveApp(id);
            break;
        }
      },
      [
        id,
        onConnect,
        onConnectionChange,
        onInCallChange,
        onLeaveApp,
        onServerListChange,
        onUnreadChange,
        url
      ]
    );

    return (
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={top}
        style={[
          styles.container,
          isBesideRail && styles.besideRail,
          !isVisible && styles.hidden
        ]}
        pointerEvents={isVisible ? 'auto' : 'none'}
        importantForAccessibility={isVisible ? 'auto' : 'no-hide-descendants'}
      >
        {!hasFailed && (
          <WebView<object>
            ref={handleRef}
            source={{ uri: url }}
            style={styles.webView}
            applicationNameForUserAgent={getMobileUserAgent(
              MOBILE_BRIDGE_VERSION
            )}
            injectedJavaScript={PAGE_GAP_SCRIPT}
            originWhitelist={ANY_ORIGIN}
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            webviewDebuggingEnabled={__DEV__}
            onLoadStart={handleLoadStart}
            onLoadEnd={handleLoadEnd}
            onError={handleFailure}
            onHttpError={handleHttpError}
            onRenderProcessGone={handleRenderProcessGone}
            onShouldStartLoadWithRequest={handleShouldStartLoad}
            onOpenWindow={handleOpenWindow}
            onMessage={handleMessage}
          />
        )}
        {isLoading && !hasFailed && (
          <ActivityIndicator
            style={styles.loading}
            size="large"
            color={colors.muted}
          />
        )}
        {hasFailed && <LoadError name={name} onRetry={handleRetry} />}
      </KeyboardAvoidingView>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background
  },
  besideRail: { right: MOBILE_SERVER_LIST_WIDTH },
  hidden: { opacity: 0 },
  webView: { flex: 1, backgroundColor: colors.background },
  loading: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background
  }
});
