import { useDevices } from '@/components/devices-provider/hooks/use-devices';
import { ScreenShareSettings } from '@/components/screen-share-settings';
import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import { usePublicServerSettings } from '@/features/server/hooks';
import { isDesktopApp } from '@/helpers/is-desktop-app';
import type { TDeviceSettings } from '@/types';
import {
  Alert,
  AlertDescription,
  Group,
  LoadingCard,
  SettingsSection,
  Switch
} from '@sharkord/ui';
import { Info } from 'lucide-react';
import { memo, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const ScreenSharing = memo(() => {
  const { t } = useTranslation('settings');
  const settings = usePublicServerSettings();
  const { devices, saveDevices, loading } = useDevices();
  const onSave = useCallback(
    async (values: TDeviceSettings) => saveDevices(values),
    [saveDevices]
  );
  const { values, onChange, reset } = useSettingsForm<TDeviceSettings>({
    initialValues: devices,
    onSave,
    successMessage: t('deviceSettingsSaved'),
    errorMessage: t('failedSaveDeviceSettings')
  });

  const handleSimulcastChange = useCallback(
    (checked: boolean) => onChange('simulcastEnabled', checked),
    [onChange]
  );

  useEffect(() => {
    reset(devices);
  }, [devices, reset]);

  if (loading) {
    return <LoadingCard className="h-[600px]" />;
  }

  return (
    <SettingsSection
      title={t('screenSharingTitle')}
      description={t('screenSharingDesc')}
    >
      {!isDesktopApp() && (
        <Alert variant="default">
          <Info />
          <AlertDescription>
            {t('screenSharingDesktopAppHint')}
          </AlertDescription>
        </Alert>
      )}

      <Group
        label={t('simulcastUserLabel')}
        description={
          settings?.webRtcSimulcastEnabled
            ? t('simulcastUserDesc')
            : t('simulcastDisabledByServerDesc')
        }
      >
        <Switch
          checked={!!values.simulcastEnabled}
          disabled={!settings?.webRtcSimulcastEnabled}
          onCheckedChange={handleSimulcastChange}
        />
      </Group>

      <ScreenShareSettings values={values} onChange={onChange} />

      <span className="text-sm text-muted-foreground">
        {t('screenSharingNote')}
      </span>
    </SettingsSection>
  );
});

export { ScreenSharing };
