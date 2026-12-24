import { showDialog } from '@/helpers/dialog';
import type { TMobileServer } from '@/helpers/server-store';
import { colors } from '@/theme';
import type {
  TDesktopConnectionState,
  TDesktopMismatch,
  TDesktopUnreadState
} from '@sharkord/shared';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native';
import errorIcon from '../../../assets/circle-alert.png';
import appOutdatedIcon from '../../../assets/circle-arrow-up.png';
import signedOutIcon from '../../../assets/log-in.png';
import defaultLogo from '../../../assets/logo.png';
import serverOutdatedIcon from '../../../assets/triangle-alert.png';
import disconnectedIcon from '../../../assets/unplug.png';

const MAX_UNREAD_COUNT = 99;

const STATUS_ICONS = {
  'signed-out': signedOutIcon,
  disconnected: disconnectedIcon,
  error: errorIcon,
  'server-outdated': serverOutdatedIcon,
  'app-outdated': appOutdatedIcon
};

const MISMATCH_COLORS = {
  'server-outdated': colors.warning,
  'app-outdated': colors.info
};

export type TServerStatus =
  TDesktopConnectionState | TDesktopMismatch | 'error';

const isMismatch = (
  status: TServerStatus | undefined
): status is TDesktopMismatch =>
  status === 'server-outdated' || status === 'app-outdated';

type TServerButtonProps = {
  server: TMobileServer;
  isSelected: boolean;
  isInCall: boolean;
  unread: TDesktopUnreadState | undefined;
  status: TServerStatus | undefined;
  onSelect: (id: string) => void;
  onRemove: (server: TMobileServer) => void;
};

export const ServerButton = memo(
  ({
    server,
    isSelected,
    isInCall,
    unread,
    status,
    onSelect,
    onRemove
  }: TServerButtonProps) => {
    const { t } = useTranslation();
    const { id, name, iconUrl } = server;
    const [failedIconUrl, setFailedIconUrl] = useState<string | null>(null);
    const problem = status === 'connected' ? undefined : status;
    const mismatch = isMismatch(problem) ? problem : undefined;
    const lostStatus = isMismatch(problem) ? undefined : problem;
    const unreadCount = unread?.count ?? 0;
    const label = [
      name,
      isInCall && t('inCall'),
      lostStatus && t(`serverStatus.${lostStatus}`)
    ]
      .filter(Boolean)
      .join(', ');

    const handleSelect = useCallback(() => {
      if (isSelected && mismatch) {
        showDialog({ title: name, message: t(`mismatch.${mismatch}`) });

        return;
      }

      onSelect(id);
    }, [id, isSelected, mismatch, name, onSelect, t]);

    const handleIconError = useCallback(() => {
      setFailedIconUrl(iconUrl);
    }, [iconUrl]);

    const handleLongPress = useCallback(async () => {
      const isConfirmed = await showDialog({
        title: t('removeDialog.title'),
        message: t('removeDialog.message', { name }),
        confirmLabel: t('removeDialog.confirm'),
        cancelLabel: t('removeDialog.cancel'),
        isDestructive: true
      });

      if (!isConfirmed) return;

      onRemove(server);
    }, [name, onRemove, server, t]);

    return (
      <View style={styles.container}>
        {(isSelected || unreadCount > 0) && (
          <View style={[styles.pill, isSelected && styles.selectedPill]} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={mismatch && t(`mismatch.${mismatch}`)}
          accessibilityState={{ selected: isSelected }}
          accessibilityValue={
            unreadCount > 0 ? { text: String(unreadCount) } : undefined
          }
          onPress={handleSelect}
          onLongPress={handleLongPress}
        >
          {iconUrl && iconUrl !== failedIconUrl ? (
            <Image
              source={{ uri: iconUrl }}
              style={[styles.icon, lostStatus && styles.dimmed]}
              onError={handleIconError}
            />
          ) : (
            <View style={[styles.fallback, lostStatus && styles.dimmed]}>
              <Image source={defaultLogo} style={styles.logo} />
            </View>
          )}
          {isInCall && <View style={styles.ring} />}
          {mismatch && (
            <View
              style={[styles.ring, { borderColor: MISMATCH_COLORS[mismatch] }]}
            />
          )}
          {problem && (
            <View style={styles.status}>
              {problem === 'connecting' ? (
                <ActivityIndicator size={14} color={colors.muted} />
              ) : (
                <Image
                  source={STATUS_ICONS[problem]}
                  style={styles.statusIcon}
                />
              )}
            </View>
          )}
          {!problem && unreadCount > 0 && (
            <View style={[styles.badge, unread?.mentioned && styles.mentioned]}>
              <Text
                style={[
                  styles.badgeLabel,
                  unread?.mentioned && styles.mentionedLabel
                ]}
              >
                {unreadCount > MAX_UNREAD_COUNT
                  ? `${MAX_UNREAD_COUNT}+`
                  : unreadCount}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  pill: {
    position: 'absolute',
    left: 0,
    width: 4,
    height: 8,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: colors.foreground
  },
  selectedPill: { height: 40 },
  icon: { width: 48, height: 48, borderRadius: 16 },
  fallback: { width: 48, height: 48, padding: 6 },
  dimmed: { opacity: 0.5 },
  logo: { width: 36, height: 36 },
  ring: {
    position: 'absolute',
    top: -4,
    right: -4,
    bottom: -4,
    left: -4,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.success
  },
  badge: {
    position: 'absolute',
    right: -8,
    bottom: -8,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 4,
    borderColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary
  },
  status: {
    position: 'absolute',
    right: -8,
    bottom: -8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card
  },
  statusIcon: { width: 14, height: 14 },
  mentioned: { backgroundColor: colors.mention },
  badgeLabel: {
    color: colors.primaryForeground,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500'
  },
  mentionedLabel: { color: '#ffffff' }
});
