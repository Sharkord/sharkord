import { cn } from '@/lib/utils';
import { TestId } from '@sharkord/shared';
import { Badge, Button } from '@sharkord/ui';
import { Check } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

type TExpirationOptionProps = {
  value: number | null;
  label: string;
  isSelected: boolean;
  isDefault: boolean;
  onSelect: (value: number | null) => void;
};

const ExpirationOption = memo(
  ({
    value,
    label,
    isSelected,
    isDefault,
    onSelect
  }: TExpirationOptionProps) => {
    const { t } = useTranslation('common');

    const handleClick = useCallback(() => onSelect(value), [onSelect, value]);

    return (
      <Button
        type="button"
        variant="ghost"
        aria-pressed={isSelected}
        onClick={handleClick}
        className="w-full justify-start font-normal"
        data-testid={TestId.FILE_EXPIRATION_OPTION}
        data-value={value ?? 'never'}
      >
        <Check className={cn(!isSelected && 'invisible')} />
        <span className="truncate">{label}</span>
        {isDefault && (
          <Badge variant="secondary" className="ml-auto">
            {t('fileExpirationDefault')}
          </Badge>
        )}
      </Button>
    );
  }
);

export { ExpirationOption };
