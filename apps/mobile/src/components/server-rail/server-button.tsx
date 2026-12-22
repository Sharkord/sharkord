import type { TMobileServer } from '@/helpers/server-store';
import { colors } from '@/theme';
import type { TDesktopUnreadState } from '@sharkord/shared';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import defaultLogo from '../../../assets/logo.png';

const MAX_UNREAD_COUNT = 99;

type TServerButtonProps = {
  server: TMobileServer;
  isSelected: boolean;
  isInCall: boolean;
  unread: TDesktopUnreadState | undefined;
  onSelect: (id: string) => void;
  onRemove: (server: TMobileServer) => void;
};

export const ServerButton = memo(
  ({
    server,
    isSelected,
    isInCall,
    unread,
    onSelect,
    onRemove
  }: TServerButtonProps) => {
    const { t } = useTranslation();
    const { id, name, iconUrl } = server;
    const [failedIconUrl, setFailedIconUrl] = useState<string | null>(null);
    const unreadCount = unread?.count ?? 0;

    const handleSelect = useCallback(() => {
      onSelect(id);
    }, [id, onSelect]);

    const handleIconError = useCallback(() => {
      setFailedIconUrl(iconUrl);
    }, [iconUrl]);

    const handleLongPress = useCallback(() => {
      Alert.alert(
        t('removeDialog.title'),
        t('removeDialog.message', { name }),
        [
          { text: t('removeDialog.cancel'), style: 'cancel' },
          {
            text: t('removeDialog.confirm'),
            style: 'destructive',
            onPress: () => onRemove(server)
          }
        ]
      );
    }, [name, onRemove, server, t]);

    return (
      <View style={styles.container}>
        {(isSelected || unreadCount > 0) && (
          <View style={[styles.pill, isSelected && styles.selectedPill]} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isInCall ? `${name}, ${t('inCall')}` : name}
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
              style={styles.icon}
              onError={handleIconError}
            />
          ) : (
            <View style={styles.fallback}>
              <Image source={defaultLogo} style={styles.logo} />
            </View>
          )}
          {isInCall && <View style={styles.callRing} />}
          {unreadCount > 0 && (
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
  logo: { width: 36, height: 36 },
  callRing: {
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
  mentioned: { backgroundColor: colors.mention },
  badgeLabel: {
    color: colors.primaryForeground,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500'
  },
  mentionedLabel: { color: '#ffffff' }
});
