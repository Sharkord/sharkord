import { Transform } from 'stream';

const getMimeType = (contentType: string | null): string => {
  if (!contentType) return '';

  const [mimeType = ''] = contentType.split(';');
  const trimmed = mimeType.trim();

  return trimmed.toLowerCase();
};

const getTotalSize = (headers: Headers): number | undefined => {
  const contentRange = headers.get('content-range');
  const contentLength = headers.get('content-length');
  let size = NaN;

  if (contentRange) {
    const [, total = ''] = contentRange.split('/');

    size = Number(total);
  } else if (contentLength) {
    size = Number(contentLength);
  }

  return Number.isFinite(size) ? size : undefined;
};

const createSizeLimiter = (maxBytes: number) => {
  let received = 0;

  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;

      if (received > maxBytes) {
        callback(new Error('Media is larger than the proxy limit'));

        return;
      }

      callback(null, chunk);
    }
  });
};

export { createSizeLimiter, getMimeType, getTotalSize };
