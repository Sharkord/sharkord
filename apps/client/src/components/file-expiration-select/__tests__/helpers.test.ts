import { describe, expect, test } from 'bun:test';
import { enUS, es, ru } from 'date-fns/locale';
import {
  formatExpiration,
  formatExpirationUnit,
  getExpirationOptions,
  parseCustomExpiration,
  splitExpiration,
  type TExpirationUnit
} from '../helpers';

const PRESETS = [60, 3600, 86400, 604800, 2592000, 31536000];

describe('splitExpiration and formatExpiration', () => {
  const cases: [number, number, TExpirationUnit, string][] = [
    [60, 1, 'minute', '1 minute'],
    [90, 90, 'second', '90 seconds'],
    [3600, 1, 'hour', '1 hour'],
    [86400, 1, 'day', '1 day'],
    [604800, 7, 'day', '7 days'],
    [2592000, 30, 'day', '30 days'],
    [31536000, 1, 'year', '1 year'],
    [94608000, 3, 'year', '3 years'],
    [3153600000, 100, 'year', '100 years']
  ];

  test.each(cases)(
    'should express %d seconds as %d %s',
    (seconds, amount, unit, label) => {
      expect(splitExpiration(seconds)).toEqual({ amount, unit });
      expect(formatExpiration(seconds, enUS)).toBe(label);
    }
  );

  test('should format durations in the given locale', () => {
    expect(formatExpiration(604800, es)).toBe('7 días');
    expect(formatExpiration(604800, ru)).toBe('7 дней');
  });
});

describe('formatExpirationUnit', () => {
  test('should agree with the amount in the given locale', () => {
    expect(formatExpirationUnit(1, 'minute', 'es')).toBe('minuto');
    expect(formatExpirationUnit(45, 'minute', 'es')).toBe('minutos');
    expect(formatExpirationUnit(3, 'day', 'ru')).toBe('дня');
    expect(formatExpirationUnit(5, 'day', 'zh-CN')).toBe('天');
  });
});

describe('getExpirationOptions', () => {
  test('should list the presets and never without a default value', () => {
    expect(getExpirationOptions()).toEqual([...PRESETS, null]);
  });

  test('should not add an option when the default value is a preset', () => {
    expect(getExpirationOptions(31536000)).toEqual([...PRESETS, null]);
  });

  test('should not add an option when files do not expire by default', () => {
    expect(getExpirationOptions(null)).toEqual([...PRESETS, null]);
  });

  test('should add a default value outside the presets sorted by duration', () => {
    expect(getExpirationOptions(7200)).toEqual([
      60,
      3600,
      7200,
      86400,
      604800,
      2592000,
      31536000,
      null
    ]);
    expect(getExpirationOptions(94608000)).toEqual([
      ...PRESETS,
      94608000,
      null
    ]);
  });
});

describe('parseCustomExpiration', () => {
  test('should convert a valid amount to seconds', () => {
    expect(parseCustomExpiration('1', 'minute')).toBe(60);
    expect(parseCustomExpiration('45', 'minute')).toBe(2700);
    expect(parseCustomExpiration('100', 'year')).toBe(3153600000);
  });

  test('should reject empty, decimal and out of range amounts', () => {
    expect(parseCustomExpiration('', 'minute')).toBeUndefined();
    expect(parseCustomExpiration('1.5', 'hour')).toBeUndefined();
    expect(parseCustomExpiration('0', 'day')).toBeUndefined();
    expect(parseCustomExpiration('-1', 'day')).toBeUndefined();
    expect(parseCustomExpiration('59', 'second')).toBeUndefined();
    expect(parseCustomExpiration('101', 'year')).toBeUndefined();
  });
});
