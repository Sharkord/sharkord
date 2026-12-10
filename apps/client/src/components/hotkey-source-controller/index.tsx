import { useHotkeysEnabled } from '@/features/app/hooks';
import { useServerId, useServerName } from '@/features/server/hooks';
import { isDesktopApp } from '@/helpers/is-desktop-app';
import { createBridgeSource } from '@/lib/hotkeys/bridge-source';
import { createCompositeSource } from '@/lib/hotkeys/composite-source';
import { createDesktopSource } from '@/lib/hotkeys/desktop-source';
import { hotkeys } from '@/lib/hotkeys/dispatcher';
import { comboToAccelerator } from '@sharkord/shared';
import { memo, useEffect } from 'react';

// electron cannot register every combo (extra keys have no accelerator), so
// the bridge serves the ones the desktop cannot take
const canServeDesktop = (combo: string): boolean => {
  const result = comboToAccelerator(combo);

  return !('error' in result);
};

const createSource = (serverId: string, serverName: string) => {
  if (isDesktopApp()) {
    return createCompositeSource({
      primary: createDesktopSource(),
      fallback: createBridgeSource({ serverId, serverName }),
      canServePrimary: canServeDesktop
    });
  }

  return createBridgeSource({ serverId, serverName });
};

const HotkeySourceController = memo(() => {
  const serverId = useServerId();
  const serverName = useServerName();
  const hotkeysEnabled = useHotkeysEnabled();

  useEffect(() => {
    if (!hotkeysEnabled || !serverId) {
      return;
    }

    hotkeys.setSource(createSource(serverId, serverName ?? ''));

    return () => {
      hotkeys.setSource(undefined);
    };
  }, [hotkeysEnabled, serverId, serverName]);

  return null;
});

export { HotkeySourceController };
