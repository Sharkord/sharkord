import { useDateLocale } from '@/hooks/use-date-locale';
import { TestId } from '@sharkord/shared';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@sharkord/ui';
import { memo, useCallback, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CUSTOM_UNITS,
  formatExpirationUnit,
  parseCustomExpiration,
  splitExpiration,
  type TExpirationUnit
} from './helpers';

type TCustomExpirationProps = {
  initialSeconds: number | null;
  onApply: (seconds: number) => void;
};

const CustomExpiration = memo(
  ({ initialSeconds, onApply }: TCustomExpirationProps) => {
    const { t } = useTranslation('common');
    const dateLocale = useDateLocale();
    const initial =
      initialSeconds === null ? undefined : splitExpiration(initialSeconds);
    const [amount, setAmount] = useState(String(initial?.amount ?? ''));
    const [unit, setUnit] = useState<TExpirationUnit>(
      initial?.unit ?? 'minute'
    );
    const units = CUSTOM_UNITS.includes(unit)
      ? CUSTOM_UNITS
      : [unit, ...CUSTOM_UNITS];
    const seconds = parseCustomExpiration(amount, unit);

    const handleAmountChange = useCallback(
      (event: ChangeEvent<HTMLInputElement>) => setAmount(event.target.value),
      []
    );

    const handleUnitChange = useCallback(
      (nextUnit: string) => setUnit(nextUnit as TExpirationUnit),
      []
    );

    const handleApply = useCallback(() => {
      if (seconds === undefined) return;

      onApply(seconds);
    }, [seconds, onApply]);

    return (
      <div
        className="flex flex-col gap-2 px-2 pb-1"
        data-testid={TestId.FILE_EXPIRATION_CUSTOM}
      >
        <span className="text-xs text-muted-foreground">
          {t('fileExpirationCustom')}
        </span>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            value={amount}
            onChange={handleAmountChange}
            onEnter={handleApply}
            aria-label={t('fileExpirationAmount')}
          />
          <Select value={unit} onValueChange={handleUnitChange}>
            <SelectTrigger aria-label={t('fileExpirationUnit')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {units.map((option) => (
                <SelectItem key={option} value={option}>
                  {formatExpirationUnit(
                    Number(amount),
                    option,
                    dateLocale.code
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            onClick={handleApply}
            disabled={seconds === undefined}
          >
            {t('fileExpirationApply')}
          </Button>
        </div>
      </div>
    );
  }
);

export { CustomExpiration };
