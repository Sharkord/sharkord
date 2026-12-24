import { describe, expect, test } from 'bun:test';
import { getMobileAppVersion, getMobileUserAgent } from '../mobile';

const ANDROID_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';

describe('getMobileAppVersion', () => {
  test('should find the version the app put in the user agent', () => {
    const userAgent = `${ANDROID_USER_AGENT} ${getMobileUserAgent(12)}`;

    expect(getMobileAppVersion(userAgent)).toBe(12);
  });

  // released apps and servers cannot be changed afterwards, both sides rely on this format
  test('should keep the format of the user agent', () => {
    expect(getMobileUserAgent(1)).toBe('SharkordMobile/1');
  });

  test('should find nothing in a browser', () => {
    expect(getMobileAppVersion(ANDROID_USER_AGENT)).toBeUndefined();
  });
});
