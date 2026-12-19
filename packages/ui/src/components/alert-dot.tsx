import { TestId } from '@sharkord/shared';
import { memo } from 'react';
import { cn } from '../lib/utils';

type TAlertDotProps = {
  label: string;
  className?: string;
};

const AlertDot = memo(({ label, className }: TAlertDotProps) => (
  <span
    role="img"
    aria-label={label}
    data-testid={TestId.ALERT_DOT}
    className={cn('size-2 shrink-0 rounded-full bg-destructive', className)}
  />
));

export { AlertDot };
