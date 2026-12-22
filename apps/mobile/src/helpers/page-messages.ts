import {
  mobileClientMessageSchema,
  type TMobileClientMessage
} from '@sharkord/shared';
import { z } from 'zod';

const PAGE_GAP_TYPE = 'page-gap';

export const PAGE_GAP_SCRIPT = `
  (() => {
    let last = Date.now();

    setInterval(() => {
      const now = Date.now();
      const seconds = Math.round((now - last) / 1000);

      last = now;

      if (seconds > 8) {
        window.ReactNativeWebView.postMessage(
          JSON.stringify({ type: '${PAGE_GAP_TYPE}', seconds })
        );
      }
    }, 5000);
  })();
  true;
`;

const pageMessageSchema = z.union([
  mobileClientMessageSchema,
  z.object({ type: z.literal(PAGE_GAP_TYPE), seconds: z.number() })
]);

export type TPageMessage =
  TMobileClientMessage | { type: typeof PAGE_GAP_TYPE; seconds: number };

export const parsePageMessage = (data: string): TPageMessage | undefined => {
  try {
    const result = pageMessageSchema.safeParse(JSON.parse(data));

    return result.data;
  } catch {
    return undefined;
  }
};
