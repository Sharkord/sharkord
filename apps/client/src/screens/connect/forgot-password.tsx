import { getServerUrl } from '@/helpers/get-file-url';
import { useForm } from '@/hooks/use-form';
import { Button, Group, Input } from '@sharkord/ui';
import { memo, useCallback, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TForgotPasswordProps = {
  initialIdentity: string;
  onReset: (token: string, recoveryCode?: string) => Promise<void>;
  onBack: () => void;
};

const ForgotPassword = memo(
  ({ initialIdentity, onReset, onBack }: TForgotPasswordProps) => {
    const { t } = useTranslation('connect');
    const { values, errors, r, setErrors } = useForm({
      identity: initialIdentity,
      code: '',
      password: '',
      confirmPassword: ''
    });
    const [loading, setLoading] = useState(false);

    const codeError = useMemo(() => {
      switch (errors.code) {
        case 'tooManyAttempts':
          return t('tooManyAttempts');
        case 'Invalid identity or recovery code':
          return t('invalidRecoveryCode');
        default:
          return errors.code;
      }
    }, [errors.code, t]);

    const onResetClick = useCallback(async () => {
      if (values.password !== values.confirmPassword) {
        setErrors({ confirmPassword: t('passwordsDoNotMatch') });
        return;
      }

      setLoading(true);

      try {
        const response = await fetch(`${getServerUrl()}/reset-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            identity: values.identity,
            code: values.code,
            password: values.password
          })
        });

        if (response.status === 429) {
          setErrors({ code: 'tooManyAttempts' });
          return;
        }

        if (!response.ok) {
          const data = await response.json();

          setErrors(data.errors || {});
          return;
        }

        const data = (await response.json()) as {
          token: string;
          recoveryCode?: string;
        };

        await onReset(data.token, data.recoveryCode);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);

        toast.error(t('connectError', { message: errorMessage }));
      } finally {
        setLoading(false);
      }
    }, [values, setErrors, onReset, t]);

    const onFormSubmit = useCallback(
      (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        onResetClick();
      },
      [onResetClick]
    );

    return (
      <form className="flex flex-col gap-4" onSubmit={onFormSubmit}>
        <div className="flex flex-col gap-1">
          <span className="font-semibold">{t('forgotPasswordTitle')}</span>
          <span className="text-sm text-muted-foreground">
            {t('forgotPasswordDesc')}
          </span>
        </div>
        <Group label={t('identityLabel')}>
          <Input
            {...r('identity')}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
          />
        </Group>
        <Group label={t('recoveryCodeLabel')}>
          <Input
            {...r('code')}
            error={codeError}
            autoComplete="one-time-code"
          />
        </Group>
        <Group label={t('newPasswordLabel')}>
          <Input {...r('password', 'password')} autoComplete="new-password" />
        </Group>
        <Group label={t('confirmNewPasswordLabel')}>
          <Input
            {...r('confirmPassword', 'password')}
            autoComplete="new-password"
          />
        </Group>
        <div className="flex flex-col gap-2">
          <Button
            type="submit"
            className="w-full"
            variant="outline"
            disabled={
              loading ||
              !values.identity ||
              !values.code ||
              !values.password ||
              !values.confirmPassword
            }
          >
            {t('resetPasswordBtn')}
          </Button>
          <Button
            type="button"
            className="w-full"
            variant="ghost"
            onClick={onBack}
          >
            {t('backToLoginBtn')}
          </Button>
        </div>
      </form>
    );
  }
);

export { ForgotPassword };
