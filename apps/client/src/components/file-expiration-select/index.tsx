import { useDateLocale } from '@/hooks/use-date-locale';
import { TestId } from '@sharkord/shared';
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Separator
} from '@sharkord/ui';
import { ChevronDown } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CustomExpiration } from './custom-expiration';
import { ExpirationOption } from './expiration-option';
import { formatExpiration, getExpirationOptions } from './helpers';

type TFileExpirationSelectProps = {
  value: number | null;
  defaultValue?: number | null;
  disabled?: boolean;
  onChange: (value: number | null) => void;
};

const FileExpirationSelect = memo(
  ({ value, defaultValue, disabled, onChange }: TFileExpirationSelectProps) => {
    const { t } = useTranslation('common');
    const dateLocale = useDateLocale();
    const [isOpen, setIsOpen] = useState(false);

    const options = useMemo(
      () => getExpirationOptions(defaultValue),
      [defaultValue]
    );

    const getLabel = useCallback(
      (seconds: number | null) =>
        seconds === null
          ? t('fileExpirationNever')
          : formatExpiration(seconds, dateLocale),
      [t, dateLocale]
    );

    const handleSelect = useCallback(
      (nextValue: number | null) => {
        onChange(nextValue);
        setIsOpen(false);
      },
      [onChange]
    );

    const valueLabel = getLabel(value);

    return (
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            className="w-fit font-normal"
            aria-label={`${t('fileExpiration')}: ${valueLabel}`}
            data-testid={TestId.FILE_EXPIRATION_TRIGGER}
          >
            {valueLabel}
            <ChevronDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-80 p-2"
          aria-label={t('fileExpiration')}
        >
          {options.map((option) => (
            <ExpirationOption
              key={option ?? 'never'}
              value={option}
              label={getLabel(option)}
              isSelected={option === value}
              isDefault={option === defaultValue}
              onSelect={handleSelect}
            />
          ))}
          <Separator className="my-2" />
          <CustomExpiration
            initialSeconds={options.includes(value) ? null : value}
            onApply={handleSelect}
          />
        </PopoverContent>
      </Popover>
    );
  }
);

export { FileExpirationSelect };
