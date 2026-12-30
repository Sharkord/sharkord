import {
  STORAGE_MAX_FILE_EXPIRATION_SECONDS,
  STORAGE_MIN_FILE_EXPIRATION_SECONDS
} from '@sharkord/shared';
import { formatDuration, type Locale } from 'date-fns';

const SECONDS_PER_UNIT = {
  second: 1,
  minute: 60,
  hour: 60 * 60,
  day: 24 * 60 * 60,
  year: 365 * 24 * 60 * 60
};

type TExpirationUnit = keyof typeof SECONDS_PER_UNIT;

const UNITS_BY_SIZE: TExpirationUnit[] = ['year', 'day', 'hour', 'minute'];

const CUSTOM_UNITS = [...UNITS_BY_SIZE].reverse();

const PRESET_SECONDS = [
  SECONDS_PER_UNIT.minute,
  SECONDS_PER_UNIT.hour,
  SECONDS_PER_UNIT.day,
  7 * SECONDS_PER_UNIT.day,
  30 * SECONDS_PER_UNIT.day,
  SECONDS_PER_UNIT.year
];

const splitExpiration = (seconds: number) => {
  const unit =
    UNITS_BY_SIZE.find(
      (candidate) => seconds % SECONDS_PER_UNIT[candidate] === 0
    ) ?? 'second';

  return { amount: seconds / SECONDS_PER_UNIT[unit], unit };
};

const formatExpiration = (seconds: number, locale: Locale) => {
  const { amount, unit } = splitExpiration(seconds);

  return formatDuration({ [`${unit}s`]: amount }, { locale });
};

const formatExpirationUnit = (
  amount: number,
  unit: TExpirationUnit,
  localeCode: string
) => {
  const formatter = new Intl.NumberFormat(localeCode, {
    style: 'unit',
    unit,
    unitDisplay: 'long'
  });
  const parts = formatter.formatToParts(amount);
  const unitPart = parts.find(({ type }) => type === 'unit');

  return unitPart?.value ?? unit;
};

const getExpirationOptions = (defaultValue?: number | null) => {
  const durations = [...PRESET_SECONDS];

  if (typeof defaultValue === 'number' && !durations.includes(defaultValue)) {
    durations.push(defaultValue);
    durations.sort((a, b) => a - b);
  }

  return [...durations, null];
};

const parseCustomExpiration = (amount: string, unit: TExpirationUnit) => {
  const parsedAmount = Number(amount);
  const seconds = parsedAmount * SECONDS_PER_UNIT[unit];
  const isValid =
    Number.isInteger(parsedAmount) &&
    seconds >= STORAGE_MIN_FILE_EXPIRATION_SECONDS &&
    seconds <= STORAGE_MAX_FILE_EXPIRATION_SECONDS;

  return isValid ? seconds : undefined;
};

export {
  CUSTOM_UNITS,
  formatExpiration,
  formatExpirationUnit,
  getExpirationOptions,
  parseCustomExpiration,
  splitExpiration,
  type TExpirationUnit
};
