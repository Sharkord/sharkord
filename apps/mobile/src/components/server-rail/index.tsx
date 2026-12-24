import type { TMobileServer } from '@/helpers/server-store';
import { useSwipeLeft } from '@/hooks/use-swipe-left';
import { colors } from '@/theme';
import {
  MOBILE_SERVER_LIST_WIDTH,
  type TDesktopUnreadState
} from '@sharkord/shared';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import hideIcon from '../../../assets/panel-left-close.png';
import plusIcon from '../../../assets/plus.png';
import settingsIcon from '../../../assets/settings.png';
import { ServerButton, type TServerStatus } from './server-button';

type TServerRailProps = {
  servers: TMobileServer[];
  selectedId: string | null;
  callServerIds: string[];
  unread: Record<string, TDesktopUnreadState>;
  statuses: Record<string, TServerStatus | undefined>;
  isVisible: boolean;
  onSelect: (id: string) => void;
  onRemove: (server: TMobileServer) => void;
  onAdd: () => void;
  onOpenSettings: () => void;
  onHide?: () => void;
};

export const ServerRail = memo(
  ({
    servers,
    selectedId,
    callServerIds,
    unread,
    statuses,
    isVisible,
    onSelect,
    onRemove,
    onAdd,
    onOpenSettings,
    onHide
  }: TServerRailProps) => {
    const { t } = useTranslation();

    const swipeHandlers = useSwipeLeft(onHide);

    return (
      <View
        {...swipeHandlers}
        style={styles.rail}
        importantForAccessibility={isVisible ? 'auto' : 'no-hide-descendants'}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {servers.map((server) => (
            <ServerButton
              key={server.id}
              server={server}
              isSelected={server.id === selectedId}
              isInCall={callServerIds.includes(server.id)}
              unread={unread[server.id]}
              status={statuses[server.id]}
              onSelect={onSelect}
              onRemove={onRemove}
            />
          ))}
          <View style={styles.separator} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('addServerTitle')}
            style={styles.add}
            onPress={onAdd}
          >
            <Image source={plusIcon} style={styles.icon} />
          </Pressable>
        </ScrollView>
        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.title')}
            style={styles.action}
            onPress={onOpenSettings}
          >
            <Image source={settingsIcon} style={styles.icon} />
          </Pressable>
          {onHide && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('hideServerList')}
              style={styles.action}
              onPress={onHide}
            >
              <Image source={hideIcon} style={styles.icon} />
            </Pressable>
          )}
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  rail: { width: MOBILE_SERVER_LIST_WIDTH, backgroundColor: colors.card },
  content: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  separator: { width: 32, height: 1, backgroundColor: colors.border },
  add: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary
  },
  footer: { paddingVertical: 6 },
  action: { height: 48, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 16, height: 16 }
});
