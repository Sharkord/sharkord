import { cn } from '@/lib/utils';
import { Button, Tooltip } from '@sharkord/ui';
import { ChevronDown } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

type TVersionSplitButtonProps = {
  children: React.ReactNode;
  variant?: 'default' | 'secondary' | 'outline';
  disabled?: boolean;
  mainDisabled?: boolean;
  onClick?: () => void;
  onPickVersion: () => void;
};

const VersionSplitButton = memo(
  ({
    children,
    variant = 'default',
    disabled,
    mainDisabled,
    onClick,
    onPickVersion
  }: TVersionSplitButtonProps) => {
    const { t } = useTranslation('settings');

    return (
      <div className="flex shrink-0">
        <Button
          variant={variant}
          size="sm"
          onClick={onClick}
          disabled={disabled || mainDisabled}
          className="rounded-r-none"
        >
          {children}
        </Button>
        <Tooltip content={t('pluginOtherVersions')}>
          <Button
            variant={variant}
            size="sm"
            onClick={onPickVersion}
            disabled={disabled}
            aria-label={t('pluginOtherVersions')}
            className={cn(
              'rounded-l-none px-2',
              variant === 'outline'
                ? '-ml-px'
                : 'border-l border-l-background/20'
            )}
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </Tooltip>
      </div>
    );
  }
);

export { VersionSplitButton };
