import http, { type IncomingMessage } from 'http';
import https from 'https';
import { isIP, type LookupFunction } from 'net';
import { resolvePublicAddress } from './network';

type TFetchPublicUrlOptions = {
  headers?: Record<string, string>;
  maxRedirects: number;
  signal: AbortSignal;
};

type TPublicResponse = {
  status: number;
  headers: Headers;
  body: IncomingMessage;
  url: string;
};

const pinnedLookup =
  (address: string): LookupFunction =>
  (_hostname, options, callback) => {
    const family = isIP(address);

    if (options.all) {
      callback(null, [{ address, family }]);

      return;
    }

    callback(null, address, family);
  };

const requestPinned = (
  url: URL,
  address: string,
  headers: Record<string, string>,
  signal: AbortSignal
) =>
  new Promise<IncomingMessage>((resolve, reject) => {
    const { request } = url.protocol === 'https:' ? https : http;
    const req = request(
      url,
      { headers, signal, lookup: pinnedLookup(address) },
      resolve
    );

    req.on('error', reject);
    req.end();
  });

const toHeaders = (message: IncomingMessage): Headers => {
  const headers = new Headers();

  for (const [name, value] of Object.entries(message.headers)) {
    if (value === undefined) continue;

    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }

  return headers;
};

const fetchPublicUrl = async (
  url: string,
  { headers = {}, maxRedirects, signal }: TFetchPublicUrlOptions
): Promise<TPublicResponse | undefined> => {
  let currentUrl = url;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!URL.canParse(currentUrl)) return undefined;

    const parsed = new URL(currentUrl);
    const { protocol, hostname } = parsed;

    if (protocol !== 'http:' && protocol !== 'https:') return undefined;

    const address = await resolvePublicAddress(hostname);

    if (!address) return undefined;

    const message = await requestPinned(
      parsed,
      address,
      { ...headers, 'accept-encoding': 'identity' },
      signal
    );
    const { statusCode = 0 } = message;
    const { location } = message.headers;

    if (statusCode === 200 || statusCode === 206) {
      return {
        status: statusCode,
        headers: toHeaders(message),
        body: message,
        url: currentUrl
      };
    }

    message.destroy();

    const isRedirect = statusCode >= 300 && statusCode < 400;

    if (!isRedirect || !location) return undefined;

    currentUrl = new URL(location, currentUrl).toString();
  }

  return undefined;
};

export { fetchPublicUrl };
