import { i18nReady } from '@/i18n';
import { Toaster } from '@sharkord/ui';
import 'prosemirror-view/style/prosemirror.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { DebugInfo } from './components/debug-info/index.tsx';
import { StoreDebug } from './components/debug/store-debug.tsx';
import { DesktopController } from './components/desktop-controller/index.tsx';
import { DevicesProvider } from './components/devices-provider/index.tsx';
import { DialogsProvider } from './components/dialogs/index.tsx';
import { GlobalErrorBoundary } from './components/error-boundary/global-error-boundary.tsx';
import { HotkeySourceController } from './components/hotkey-source-controller/index.tsx';
import { KeyboardController } from './components/keyboard-controller/index.tsx';
import { MobileController } from './components/mobile-controller';
import { NotificationsController } from './components/notifications-controller';
import { PluginsController } from './components/plugins-controller/index.tsx';
import { ReadStateController } from './components/read-state-controller';
import { AutoLoginController } from './components/routing/auto-login-controller.tsx';
import { Routing } from './components/routing/index.tsx';
import { ServerScreensProvider } from './components/server-screens/index.tsx';
import { ThemeProvider } from './components/theme-provider/index.tsx';
import { VolumeControlProvider } from './components/voice-provider/volume-control-context';
import { exposePluginStore } from './features/server/plugins/plugin-store.ts';
import { store } from './features/store.ts';
import { exposeLibs, exposeReact } from './helpers/exposes.ts';
import { isDebug } from './helpers/is-debug.ts';
import { reloadOnStaleChunk } from './helpers/reload-on-stale-chunk.ts';
import { LocalStorageKey } from './helpers/storage.ts';
import './index.css';

reloadOnStaleChunk();
exposeReact();
exposeLibs();
exposePluginStore();

await i18nReady;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider
      defaultTheme="dark"
      storageKey={LocalStorageKey.VITE_UI_THEME}
    >
      <GlobalErrorBoundary>
        <DebugInfo />
        <Toaster />
        <Provider store={store}>
          {isDebug() && <StoreDebug />}
          <KeyboardController />
          <HotkeySourceController />
          <DesktopController />
          <MobileController />
          <NotificationsController />
          <ReadStateController />
          <DevicesProvider>
            <VolumeControlProvider>
              <PluginsController />
              <DialogsProvider />
              <ServerScreensProvider />
              <AutoLoginController />
              <Routing />
            </VolumeControlProvider>
          </DevicesProvider>
        </Provider>
      </GlobalErrorBoundary>
    </ThemeProvider>
  </StrictMode>
);
