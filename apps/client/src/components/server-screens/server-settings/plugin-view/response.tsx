import { Alert, AlertDescription, AlertTitle } from '@sharkord/ui';
import { CheckCircle2, XCircle } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TCommandResponse } from './types';

const formatData = (data: unknown) => {
  if (typeof data === 'string') return data;

  return JSON.stringify(data, null, 2);
};

type TResponseProps = {
  response: TCommandResponse;
};

const Response = memo(({ response }: TResponseProps) => {
  const { t } = useTranslation('settings');

  if (!response.success) {
    return (
      <Alert variant="destructive">
        <XCircle />
        <AlertTitle>{t('commandFailed')}</AlertTitle>
        <AlertDescription>{response.error}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        <CheckCircle2 className="h-4 w-4 text-green-500" />
        {t('commandExecutedSuccess')}
      </div>
      {response.data !== undefined && (
        <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-words">
          {formatData(response.data)}
        </pre>
      )}
    </div>
  );
});

export { Response };
