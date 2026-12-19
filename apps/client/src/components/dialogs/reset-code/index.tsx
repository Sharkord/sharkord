import { RecoveryCode } from '@/components/recovery-code';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@sharkord/ui';
import { format } from 'date-fns';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TDialogBaseProps } from '../types';

type TResetCodeDialogProps = TDialogBaseProps & {
  code: string;
  expiresAt: number;
  userName: string;
};

const ResetCodeDialog = memo(
  ({ isOpen, close, code, expiresAt, userName }: TResetCodeDialogProps) => {
    const { t } = useTranslation('dialogs');

    return (
      <AlertDialog open={isOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('resetCodeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('resetCodeDesc', {
                name: userName,
                time: format(expiresAt, 'p')
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <RecoveryCode code={code} />
          <AlertDialogFooter>
            <AlertDialogAction onClick={close}>{t('close')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
);

export { ResetCodeDialog };
