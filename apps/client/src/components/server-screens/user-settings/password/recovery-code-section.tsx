import { RecoveryCode } from '@/components/recovery-code';
import { useForm } from '@/hooks/use-form';
import { getTRPCClient } from '@/lib/trpc';
import { Button, Group, Input, SettingsSection } from '@sharkord/ui';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

const RecoveryCodeSection = memo(() => {
  const { t } = useTranslation('settings');
  const { r, values, errors, onChange, setTrpcErrors } = useForm({
    password: ''
  });
  const [code, setCode] = useState<string>();
  const [loading, setLoading] = useState(false);

  const onGenerate = useCallback(async () => {
    setLoading(true);

    try {
      const trpc = getTRPCClient();
      const result = await trpc.users.generateRecoveryCode.mutate({
        password: values.password
      });

      setCode(result.code);
      onChange('password', '');
    } catch (error) {
      setTrpcErrors(error);
    } finally {
      setLoading(false);
    }
  }, [values.password, onChange, setTrpcErrors]);

  return (
    <SettingsSection
      title={t('recoveryCodeTitle')}
      description={t('recoveryCodeDesc')}
    >
      {code && <RecoveryCode code={code} downloadable />}

      <Group label={t('currentPasswordLabel')}>
        <Input
          {...r('password', 'password')}
          error={errors.password ?? errors._general}
          onEnter={onGenerate}
        />
      </Group>

      <Button
        variant="outline"
        onClick={onGenerate}
        disabled={loading || !values.password}
      >
        {t('generateRecoveryCodeBtn')}
      </Button>
    </SettingsSection>
  );
});

export { RecoveryCodeSection };
