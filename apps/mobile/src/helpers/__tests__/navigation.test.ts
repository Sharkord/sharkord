import { describe, expect, test } from 'bun:test';
import { getNavigation, isOidcUrl } from '../navigation';

const SERVER = 'https://chat.example.com';

describe('getNavigation', () => {
  test('loads pages of the server itself', () => {
    expect(getNavigation(`${SERVER}/?invite=abc`, SERVER, false)).toBe('load');
  });

  test('sends every other site to the browser', () => {
    expect(getNavigation('https://example.com', SERVER, false)).toBe('browser');
    expect(getNavigation(`${SERVER}:8443/`, SERVER, false)).toBe('browser');
    expect(
      getNavigation('https://chat.example.com.evil.com', SERVER, false)
    ).toBe('browser');
    expect(getNavigation('http://chat.example.com', SERVER, false)).toBe(
      'browser'
    );
  });

  test('loads an identity provider only while signing in', () => {
    expect(getNavigation('https://login.example.com', SERVER, true)).toBe(
      'load'
    );
  });

  test('never loads other schemes, not even while signing in', () => {
    expect(getNavigation('mailto:a@example.com', SERVER, true)).toBe('app');
    expect(getNavigation('javascript:alert(1)', SERVER, true)).toBe('blocked');
    expect(getNavigation('file:///etc/hosts', SERVER, true)).toBe('blocked');
  });
});

describe('isOidcUrl', () => {
  test('matches the sign in routes of the server only', () => {
    expect(isOidcUrl(`${SERVER}/oidc/login`, SERVER)).toBe(true);
    expect(isOidcUrl(`${SERVER}/`, SERVER)).toBe(false);
    expect(isOidcUrl('https://evil.com/oidc/login', SERVER)).toBe(false);
    expect(isOidcUrl('not a url', SERVER)).toBe(false);
  });
});
