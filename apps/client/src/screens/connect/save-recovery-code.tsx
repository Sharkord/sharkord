import { RecoveryCode } from '@/components/recovery-code';
import { Button } from '@sharkord/ui';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TSaveRecoveryCodeProps = {
  code: string;
  onContinue: () => Promise<void>;
};

const SaveRecoveryCode = memo(
  ({ code, onContinue }: TSaveRecoveryCodeProps) => {
    const { t } = useTranslation('connect');
    const [loading, setLoading] = useState(false);

    const onSavedClick = useCallback(async () => {
      setLoading(true);

      try {
        await onContinue();
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);

        toast.error(t('connectError', { message: errorMessage }));
      } finally {
        setLoading(false);
      }
    }, [onContinue, t]);

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-semibold">{t('saveRecoveryCodeTitle')}</span>
          <span className="text-sm text-muted-foreground">
            {t('saveRecoveryCodeDesc')}
          </span>
        </div>
        <RecoveryCode code={code} downloadable />
        <Button className="w-full" onClick={onSavedClick} disabled={loading}>
          {t('savedRecoveryCodeBtn')}
        </Button>
      </div>
    );
  }
);

export { SaveRecoveryCode };
