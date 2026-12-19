import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import { usePublicServerSettings } from '@/features/server/hooks';
import { useOwnUserPasswordSet } from '@/features/server/users/hooks';
import { cleanup, getTRPCClient } from '@/lib/trpc';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Group,
  Input,
  SettingsSection
} from '@sharkord/ui';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { RecoveryCodeSection } from './recovery-code-section';

type TPasswordValues = {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
};

const Password = memo(() => {
  const { t } = useTranslation('settings');
  const canChangePassword = useOwnUserPasswordSet();
  const settings = usePublicServerSettings();

  const onSave = useCallback(async (values: TPasswordValues) => {
    const trpc = getTRPCClient();

    await trpc.users.updatePassword.mutate(values);
    cleanup();
  }, []);

  const { r } = useSettingsForm<TPasswordValues>({
    initialValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: ''
    },
    onSave,
    successMessage: t('passwordUpdated'),
    errorMessage: t('failedUpdatePassword')
  });

  return (
    <div className="space-y-4">
      <SettingsSection
        title={t('passwordTitle')}
        description={t('passwordDesc')}
      >
        {!canChangePassword && (
          <Alert variant="info">
            <AlertTitle>{t('passwordManagedBySsoTitle')}</AlertTitle>
            <AlertDescription>{t('passwordManagedBySsoDesc')}</AlertDescription>
          </Alert>
        )}

        <Group label={t('currentPasswordLabel')}>
          <Input
            {...r('currentPassword', 'password')}
            disabled={!canChangePassword}
          />
        </Group>

        <Group label={t('newPasswordLabel')}>
          <Input
            {...r('newPassword', 'password')}
            disabled={!canChangePassword}
          />
        </Group>

        <Group label={t('confirmNewPasswordLabel')}>
          <Input
            {...r('confirmNewPassword', 'password')}
            disabled={!canChangePassword}
          />
        </Group>
      </SettingsSection>

      {canChangePassword && settings?.allowRecoveryCodes && (
        <RecoveryCodeSection />
      )}
    </div>
  );
});

export { Password };
