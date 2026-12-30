import { describe, expect, test } from 'bun:test';
import { enUS } from 'date-fns/locale';
import { getUpcomingTime } from '../helpers';

const ONE_DAY = 24 * 60 * 60 * 1000;

describe('getUpcomingTime', () => {
  test('should describe the time left until a future date', () => {
    const date = new Date(Date.now() + 3 * ONE_DAY);

    expect(getUpcomingTime(date, enUS)).toBe('in 3 days');
  });

  test('should never describe a reached date as past', () => {
    const now = Date.now();

    expect(getUpcomingTime(new Date(now), enUS)).toBe('in less than a minute');
    expect(getUpcomingTime(new Date(now - ONE_DAY), enUS)).toBe(
      'in less than a minute'
    );
  });
});
