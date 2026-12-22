import { classifyLink } from '@sharkord/shared';

export type TNavigation = 'load' | 'browser' | 'app' | 'blocked';

export const getOrigin = (url: string) => {
  try {
    const { origin } = new URL(url);

    return origin;
  } catch {
    return null;
  }
};

export const isOidcUrl = (url: string, serverUrl: string) => {
  if (getOrigin(url) !== serverUrl) {
    return false;
  }

  const { pathname } = new URL(url);

  return pathname.startsWith('/oidc/');
};

export const getNavigation = (
  url: string,
  serverUrl: string,
  isSigningIn: boolean
): TNavigation => {
  if (getOrigin(url) === serverUrl) {
    return 'load';
  }

  const kind = classifyLink(url);

  if (kind !== 'web') {
    return kind;
  }

  return isSigningIn ? 'load' : 'browser';
};
