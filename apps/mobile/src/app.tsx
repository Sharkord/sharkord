import { AddServer } from '@/components/add-server';
import { ServerRail } from '@/components/server-rail';
import { ServerView } from '@/components/server-view';
import type { TMobileServer } from '@/helpers/server-store';
import { dispatchToServer } from '@/helpers/server-webviews';
import { useIsAppHidden } from '@/hooks/use-is-app-hidden';
import { useMediaRequests } from '@/hooks/use-media-requests';
import { useRailSlide } from '@/hooks/use-rail-slide';
import { useServers } from '@/hooks/use-servers';
import { useVoiceCalls } from '@/hooks/use-voice-calls';
import { colors } from '@/theme';
import {
  MOBILE_SERVER_LIST_WIDTH,
  MobileAppEvent,
  type TDesktopUnreadState
} from '@sharkord/shared';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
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
};

const DEFAULT_RAIL_STATE: TRailState = {
  isVisible: true,
  isControlledByPage: false
};

const isBesideRail = ({ isVisible, isControlledByPage }: TRailState) =>
  isVisible && !isControlledByPage;

export const App = memo(() => {
  const { t } = useTranslation();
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
  const [isAdding, setIsAdding] = useState(false);
  const [unread, setUnread] = useState<Record<string, TDesktopUnreadState>>({});
  const [railStates, setRailStates] = useState<Record<string, TRailState>>({});
  const justPickedIdRef = useRef<string | null>(null);

  useMediaRequests(servers, allowMedia);

  const isWide = width >= WIDE_SCREEN_WIDTH;
  const isAddVisible = isAdding || selectedId === null;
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

        if (isAdding) {
          setIsAdding(false);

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
  }, [isAdding, isRailVisible, openChannelList, selectedId]);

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
    (serverId: string, isVisible: boolean | null) => {
      if (isVisible === null) {
        setRailState(serverId, DEFAULT_RAIL_STATE);

        return;
      }

      const isJustPicked = justPickedIdRef.current === serverId;

      if (isJustPicked) {
        justPickedIdRef.current = null;
      }

      if (isJustPicked && !isVisible) {
        setRailState(serverId, { isVisible: true, isControlledByPage: true });
        openChannelList(serverId);

        return;
      }

      setRailState(serverId, { isVisible, isControlledByPage: true });
    },
    [openChannelList, setRailState]
  );

  const handleReset = useCallback(
    (serverId: string) => {
      setInCall(serverId, false);
      setRailState(serverId, DEFAULT_RAIL_STATE);
    },
    [setInCall, setRailState]
  );

  const handleOpenAdd = useCallback(() => {
    setIsAdding(true);
  }, []);

  const handleCloseAdd = useCallback(() => {
    setIsAdding(false);
  }, []);

  const handleAdd = useCallback(
    async (url: string) => {
      const error = await addServer(url);

      if (!error) {
        setIsAdding(false);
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
        console.error(error);
        Alert.alert(t('somethingWentWrong'));
      }
    },
    [removeServer, t]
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
              isVisible={isRailVisible && !isAddVisible}
              onSelect={handleSelect}
              onRemove={handleRemove}
              onAdd={handleOpenAdd}
              onHide={isWide ? undefined : handleHideRail}
            />
            <View style={styles.pages}>
              {loadedServers.map((server) => (
                <ServerView
                  key={server.id}
                  server={server}
                  isVisible={!isAddVisible && server.id === selectedId}
                  isAppHidden={isAppHidden}
                  isBesideRail={
                    !isWide && isBesideRail(getRailState(server.id))
                  }
                  onInCallChange={setInCall}
                  onUnreadChange={handleUnreadChange}
                  onServerListChange={handleServerListChange}
                  onReset={handleReset}
                />
              ))}
            </View>
          </Animated.View>
          {isAddVisible && (
            <AddServer
              hasServers={servers.length > 0}
              onAdd={handleAdd}
              onClose={handleCloseAdd}
            />
          )}
        </View>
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
