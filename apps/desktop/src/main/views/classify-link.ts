type TLinkKind = 'web' | 'app' | 'blocked';

const WEB_PROTOCOLS = new Set(['http:', 'https:']);

const BLOCKED_PROTOCOLS = new Set([
  'file:',
  'smb:',
  'javascript:',
  'vbscript:',
  'data:',
  'blob:',
  'about:',
  'chrome:',
  'devtools:',
  'view-source:'
]);

const classifyLink = (url: string): TLinkKind => {
  let protocol: string;

  try {
    ({ protocol } = new URL(url));
  } catch {
    return 'blocked';
  }

  if (WEB_PROTOCOLS.has(protocol)) {
    return 'web';
  }

  if (BLOCKED_PROTOCOLS.has(protocol)) {
    return 'blocked';
  }

  return 'app';
};

export { classifyLink };
