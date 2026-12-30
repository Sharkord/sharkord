import { FileExpirationSelect } from '@/components/file-expiration-select';
import { usePublicServerSettings } from '@/features/server/hooks';
import { Clock } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

type TFileExpirationRowProps = {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
};

const FileExpirationRow = memo(
  ({ value, onChange }: TFileExpirationRowProps) => {
    const { t } = useTranslation('common');
    const publicSettings = usePublicServerSettings();
    const defaultValue = publicSettings?.storageFileExpirationSeconds ?? null;

    return (
      <div className="flex cursor-default items-center gap-2 px-4 pt-3 text-sm text-muted-foreground">
        <Clock className="size-4 shrink-0" />
        <span>{t('fileExpiration')}</span>
        <FileExpirationSelect
          value={value === undefined ? defaultValue : value}
          defaultValue={defaultValue}
          onChange={onChange}
        />
      </div>
    );
  }
);

export { FileExpirationRow };
