import { RelativeTime } from '@/components/relative-time';
import { useDateLocale } from '@/hooks/use-date-locale';
import { TestId } from '@sharkord/shared';
import { Tooltip } from '@sharkord/ui';
import { format } from 'date-fns';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

type TFileExpirationLabelProps = {
  expiresAt: number;
};

const FileExpirationLabel = memo(({ expiresAt }: TFileExpirationLabelProps) => {
  const { t } = useTranslation('common');
  const dateLocale = useDateLocale();
  const date = useMemo(() => new Date(expiresAt), [expiresAt]);

  return (
    <RelativeTime date={date} upcoming>
      {(relativeTime) => (
        <Tooltip content={format(date, 'PPP p', { locale: dateLocale })}>
          <span data-testid={TestId.FILE_EXPIRATION_LABEL}>
            {t('fileExpiresIn', { time: relativeTime })}
          </span>
        </Tooltip>
      )}
    </RelativeTime>
  );
});

export { FileExpirationLabel };
