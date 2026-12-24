import { showDialog, showError } from '@/helpers/dialog';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Share } from 'react-native';
import { SharkordNative } from '../../../modules/sharkord-native';
import { Button } from '../button';
import { SettingsGroup } from './settings-group';

export const VoiceLogSetting = memo(() => {
  const { t } = useTranslation();

  const handleShare = useCallback(async () => {
    try {
      const log = SharkordNative.readVoiceLog();

      if (!log) {
        showDialog({ title: t('settings.voiceLogEmpty') });

        return;
      }

      await Share.share({ message: log });
    } catch (error) {
      showError(error);
    }
  }, [t]);

  return (
    <SettingsGroup
      label={t('settings.voiceLog')}
      description={t('settings.voiceLogDescription')}
    >
      <Button
        isSecondary
        label={t('settings.shareVoiceLog')}
        onPress={handleShare}
      />
    </SettingsGroup>
  );
});
