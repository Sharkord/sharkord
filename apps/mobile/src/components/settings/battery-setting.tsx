import { showError } from '@/helpers/dialog';
import { colors } from '@/theme';
import { memo, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';
import checkIcon from '../../../assets/circle-check.png';
import { SharkordNative } from '../../../modules/sharkord-native';
import { Button } from '../button';
import { SettingsGroup } from './settings-group';

export const BatterySetting = memo(() => {
  const { t } = useTranslation();
  const [isAllowed, setIsAllowed] = useState(
    SharkordNative.isBatteryUnrestricted
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', () => {
      setIsAllowed(SharkordNative.isBatteryUnrestricted());
    });

    return () => subscription.remove();
  }, []);

  const handleAllow = useCallback(() => {
    try {
      SharkordNative.requestUnrestrictedBattery();
    } catch (error) {
      showError(error);
    }
  }, []);

  return (
    <SettingsGroup
      label={t('settings.battery')}
      description={t('settings.batteryDescription')}
    >
      {isAllowed ? (
        <View style={styles.allowed}>
          <Image source={checkIcon} style={styles.icon} />
          <Text style={styles.label}>{t('settings.batteryAllowed')}</Text>
        </View>
      ) : (
        <Button
          isSecondary
          label={t('settings.allowBattery')}
          onPress={handleAllow}
        />
      )}
    </SettingsGroup>
  );
});

const styles = StyleSheet.create({
  allowed: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 16, height: 16 },
  label: { color: colors.success, fontSize: 14, fontWeight: '500' }
});
