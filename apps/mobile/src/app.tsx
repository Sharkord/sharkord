import { AddServer } from '@/components/add-server';
import { Dialog } from '@/components/dialog';
import { ServerRail } from '@/components/server-rail';
import type { TServerStatus } from '@/components/server-rail/server-button';
import { ServerView } from '@/components/server-view';
import { Settings } from '@/components/settings';
import { showError } from '@/helpers/dialog';
import type { TMobileServer } from '@/helpers/server-store';
import { dispatchToServer } from '@/helpers/server-webviews';
import { useIsAppHidden } from '@/hooks/use-is-app-hidden';
import { useMediaRequests } from '@/hooks/use-media-requests';
import { useRailSlide } from '@/hooks/use-rail-slide';
import { useServers } from '@/hooks/use-servers';
import { useVoiceCalls } from '@/hooks/use-voice-calls';
import { colors } from '@/theme';
import {
  getDesktopMismatch,
  MOBILE_BRIDGE_VERSION,
  MOBILE_SERVER_LIST_WIDTH,
  MobileAppEvent,
  type TDesktopUnreadState
} from '@sharkord/shared';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import './i18n';

const WIDE_SCREEN_WIDTH = 768;

type TRailState = {
  isVisible: boolean;
  isControlledByPage: boolean;
  isCovered: boolean;
};

const DEFAULT_RAIL_STATE: TRailState = {
  isVisible: true,
  isControlledByPage: false,
  isCovered: false
};

const isBesideRail = ({ isVisible, isControlledByPage }: TRailState) =>
  isVisible && !isControlledByPage;

export const App = memo(() => {
  const {
    servers,
    selectedId,
    recentIds,
    addServer,
    removeServer,
    selectServer,
    allowMedia
  } = useServers();
  const { callServerIds, setInCall } = useVoiceCalls(servers);
  const isAppHidden = useIsAppHidden();
  const { width } = useWindowDimensions();
  const [openScreen, setOpenScreen] = useState<'add' | 'settings' | null>(null);
  const [unread, setUnread] = useState<Record<string, TDesktopUnreadState>>({});
  const [railStates, setRailStates] = useState<Record<string, TRailState>>({});
  const [statuses, setStatuses] = useState<
    Record<string, TServerStatus | undefined>
  >({});
  const justPickedIdRef = useRef<string | null>(null);

  useMediaRequests(servers, allowMedia);

  const isWide = width >= WIDE_SCREEN_WIDTH;
  const isAddVisible = openScreen === 'add' || selectedId === null;
  const isCovered = isAddVisible || openScreen !== null;
  const getRailState = (serverId: string) =>
    railStates[serverId] ?? DEFAULT_RAIL_STATE;

  const selectedRailState =
    selectedId === null ? DEFAULT_RAIL_STATE : getRailState(selectedId);
  const { isControlledByPage } = selectedRailState;
  const isRailVisible = isWide || selectedRailState.isVisible;
  const railOffset = useRailSlide(isRailVisible);

  const loadedServers = servers.filter(
    ({ id }) =>
      id === selectedId || recentIds.includes(id) || callServerIds.includes(id)
  );

  const loadedUnread = Object.fromEntries(
    loadedServers.flatMap(({ id }) => {
      const state = unread[id];

      return state ? [[id, state]] : [];
    })
  );

  const setRailState = useCallback((serverId: string, state: TRailState) => {
    setRailStates((current) => ({ ...current, [serverId]: state }));
  }, []);

  const setRailVisible = useCallback((serverId: string, isVisible: boolean) => {
    setRailStates((current) => {
      const state = current[serverId] ?? DEFAULT_RAIL_STATE;

      if (state.isCovered) {
        return current;
      }

      return { ...current, [serverId]: { ...state, isVisible } };
    });
  }, []);

  const openChannelList = useCallback(
    (serverId: string) => {
      setRailVisible(serverId, true);
      dispatchToServer(serverId, MobileAppEvent.OPEN_CHANNEL_LIST, undefined);
    },
    [setRailVisible]
  );

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (selectedId === null) {
          return false;
        }

        if (openScreen !== null) {
          setOpenScreen(null);

          return true;
        }

        if (isControlledByPage) {
          dispatchToServer(selectedId, MobileAppEvent.BACK, undefined);

          return true;
        }

        if (isRailVisible) {
          return false;
        }

        openChannelList(selectedId);

        return true;
      }
    );

    return () => subscription.remove();
  }, [
    isControlledByPage,
    isRailVisible,
    openChannelList,
    openScreen,
    selectedId
  ]);

  const handleSelect = useCallback(
    (id: string) => {
      if (id === selectedId) return;

      const isLoaded = recentIds.includes(id) || callServerIds.includes(id);

      justPickedIdRef.current = isLoaded ? null : id;
      selectServer(id);
      openChannelList(id);
    },
    [callServerIds, openChannelList, recentIds, selectServer, selectedId]
  );

  const handleHideRail = useCallback(() => {
    if (selectedId === null) return;

    if (isControlledByPage) {
      dispatchToServer(
        selectedId,
        MobileAppEvent.CLOSE_CHANNEL_LIST,
        undefined
      );

      return;
    }

    setRailVisible(selectedId, false);
  }, [isControlledByPage, selectedId, setRailVisible]);

  const handleServerListChange = useCallback(
    (serverId: string, isVisible: boolean | null, isCovered: boolean) => {
      if (isVisible === null) {
        setRailState(serverId, DEFAULT_RAIL_STATE);

        return;
      }

      if (isCovered) {
        setRailState(serverId, {
          isVisible,
          isControlledByPage: true,
          isCovered
        });

        return;
      }

      const isJustPicked = justPickedIdRef.current === serverId;

      if (isJustPicked) {
        justPickedIdRef.current = null;
      }

      if (isJustPicked && !isVisible) {
        setRailState(serverId, {
          isVisible: true,
          isControlledByPage: true,
          isCovered
        });
        openChannelList(serverId);

        return;
      }

      setRailState(serverId, {
        isVisible,
        isControlledByPage: true,
        isCovered
      });
    },
    [openChannelList, setRailState]
  );

  const handleConnect = useCallback(
    (serverId: string, clientVersion: number) => {
      const mismatch = getDesktopMismatch(MOBILE_BRIDGE_VERSION, clientVersion);

      setStatuses((current) => ({ ...current, [serverId]: mismatch }));
    },
    []
  );

  const handleConnectionChange = useCallback(
    (serverId: string, status: TServerStatus) => {
      setStatuses((current) => ({ ...current, [serverId]: status }));
    },
    []
  );

  const handleLeaveApp = useCallback(
    (serverId: string) => {
      if (serverId !== selectedId) return;

      BackHandler.exitApp();
    },
    [selectedId]
  );

  const handleReset = useCallback(
    (serverId: string) => {
      setInCall(serverId, false);
      setStatuses((current) => ({ ...current, [serverId]: undefined }));
      setRailState(serverId, DEFAULT_RAIL_STATE);
    },
    [setInCall, setRailState]
  );

  const handleOpenAdd = useCallback(() => {
    setOpenScreen('add');
  }, []);

  const handleOpenSettings = useCallback(() => {
    setOpenScreen('settings');
  }, []);

  const handleCloseScreen = useCallback(() => {
    setOpenScreen(null);
  }, []);

  const handleAdd = useCallback(
    async (url: string) => {
      const error = await addServer(url);

      if (!error) {
        setOpenScreen(null);
      }

      return error;
    },
    [addServer]
  );

  const handleRemove = useCallback(
    async (server: TMobileServer) => {
      try {
        await removeServer(server);
      } catch (error) {
        showError(error);
      }
    },
    [removeServer]
  );

  const handleUnreadChange = useCallback(
    (serverId: string, state: TDesktopUnreadState) => {
      setUnread((current) => ({ ...current, [serverId]: state }));
    },
    []
  );

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={styles.screen}>
        <View style={styles.clip}>
          <Animated.View
            style={[
              styles.content,
              !isWide && styles.wider,
              { transform: [{ translateX: railOffset }] }
            ]}
          >
            <ServerRail
              servers={servers}
              selectedId={selectedId}
              callServerIds={callServerIds}
              unread={loadedUnread}
              statuses={statuses}
              isVisible={isRailVisible && !isCovered}
              onSelect={handleSelect}
              onRemove={handleRemove}
              onAdd={handleOpenAdd}
              onOpenSettings={handleOpenSettings}
              onHide={isWide ? undefined : handleHideRail}
            />
            <View style={styles.pages}>
              {loadedServers.map((server) => (
                <ServerView
                  key={server.id}
                  server={server}
                  isVisible={!isCovered && server.id === selectedId}
                  isAppHidden={isAppHidden}
                  isBesideRail={
                    !isWide && isBesideRail(getRailState(server.id))
                  }
                  onConnect={handleConnect}
                  onInCallChange={setInCall}
                  onUnreadChange={handleUnreadChange}
                  onServerListChange={handleServerListChange}
                  onConnectionChange={handleConnectionChange}
                  onLeaveApp={handleLeaveApp}
                  onReset={handleReset}
                />
              ))}
            </View>
          </Animated.View>
          {isAddVisible && (
            <AddServer
              hasServers={servers.length > 0}
              onAdd={handleAdd}
              onClose={handleCloseScreen}
            />
          )}
          {openScreen === 'settings' && !isAddVisible && (
            <Settings onClose={handleCloseScreen} />
          )}
        </View>
        <Dialog />
      </SafeAreaView>
    </SafeAreaProvider>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  clip: { flex: 1, overflow: 'hidden' },
  content: { flex: 1, flexDirection: 'row' },
  wider: { marginRight: -MOBILE_SERVER_LIST_WIDTH },
  pages: { flex: 1 }
});
