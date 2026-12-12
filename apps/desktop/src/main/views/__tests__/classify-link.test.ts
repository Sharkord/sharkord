import { describe, expect, test } from 'bun:test';
import { classifyLink } from '../classify-link';

describe('classifyLink', () => {
  test('opens http and https links as web links', () => {
    expect(classifyLink('http://example.com')).toBe('web');
    expect(classifyLink('HTTPS://example.com/path?q=1')).toBe('web');
  });

  test('treats custom schemes as app links', () => {
    expect(classifyLink('steam://run/440')).toBe('app');
    expect(classifyLink('mailto:someone@example.com')).toBe('app');
    expect(classifyLink('spotify:track:123')).toBe('app');
  });

  test('blocks schemes that open local files or run code', () => {
    expect(classifyLink('file:///etc/passwd')).toBe('blocked');
    expect(classifyLink('smb://host/share')).toBe('blocked');
    expect(classifyLink('javascript:alert(1)')).toBe('blocked');
    expect(classifyLink('data:text/html,hi')).toBe('blocked');
  });

  test('blocks anything that is not a url', () => {
    expect(classifyLink('not a url')).toBe('blocked');
    expect(classifyLink('')).toBe('blocked');
  });
});
