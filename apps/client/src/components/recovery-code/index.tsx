import { getServerUrl } from '@/helpers/get-file-url';
import { isMobileApp } from '@/helpers/mobile-app';
import { Button } from '@sharkord/ui';
import { Copy, Download } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TRecoveryCodeProps = {
  code: string;
  downloadable?: boolean;
};

const RecoveryCode = memo(({ code, downloadable }: TRecoveryCodeProps) => {
  const { t } = useTranslation('common');

  const onCopy = useCallback(() => {
    navigator.clipboard.writeText(code);
    toast.success(t('recoveryCodeCopied'));
  }, [code, t]);

  const canDownload = downloadable && !isMobileApp();

  const onDownload = useCallback(() => {
    const blob = new Blob([`${getServerUrl()}\n${code}\n`], {
      type: 'text/plain'
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = 'sharkord-recovery-code.txt';
    link.click();

    URL.revokeObjectURL(url);
  }, [code]);

  return (
    <div className="flex flex-col gap-2">
      <code className="select-all break-all rounded-md border bg-muted px-3 py-2 text-center font-mono text-sm">
        {code}
      </code>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={onCopy}>
          <Copy className="h-4 w-4" />
          {t('copy')}
        </Button>
        {canDownload && (
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={onDownload}
          >
            <Download className="h-4 w-4" />
            {t('download')}
          </Button>
        )}
      </div>
    </div>
  );
});

export { RecoveryCode };
