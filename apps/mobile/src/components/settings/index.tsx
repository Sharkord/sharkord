import { colors } from '@/theme';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { version } from '../../../package.json';
import { Screen } from '../screen';
import { BatterySetting } from './battery-setting';
import { SettingsSection } from './settings-section';
import { VoiceLogSetting } from './voice-log-setting';

type TSettingsProps = {
  onClose: () => void;
};

export const Settings = memo(({ onClose }: TSettingsProps) => {
  const { t } = useTranslation();

  return (
    <Screen title={t('settings.title')} onClose={onClose}>
      <SettingsSection title={t('settings.calls')}>
        <BatterySetting />
      </SettingsSection>
      <SettingsSection title={t('settings.troubleshooting')}>
        <VoiceLogSetting />
      </SettingsSection>
      <Text style={styles.version}>Sharkord v{version}</Text>
    </Screen>
  );
});

const styles = StyleSheet.create({
  version: { color: colors.muted, fontSize: 12, textAlign: 'center' }
});
