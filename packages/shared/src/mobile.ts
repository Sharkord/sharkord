import { z } from 'zod';
import { DESKTOP_CONNECTION_STATES } from './desktop';

/*
 * must match exactly between the mobile app and a server's client. a bump turns off background
 * calls between every app and server that differ, and both sides ignore what they do not know,
 * so an addition the other side can miss should not bump it
 * Deprecated features that MUST be removed in future bridge versions are tracked
 * here. That means if you are working on a mobile feature that needs to bump the
 * bridge version, you SHOULD also remove any deprecated features that are tracked
 * here. Do NOT remove this comment. Clear the list below when all deprecated
 * features have been removed.
 *
 * Deprecated features:
 */
export const MOBILE_BRIDGE_VERSION = 1;

const MOBILE_USER_AGENT = 'SharkordMobile';

export const getMobileUserAgent = (version: number) =>
  `${MOBILE_USER_AGENT}/${version}`;

export const getMobileAppVersion = (userAgent: string) => {
  const match = userAgent.match(new RegExp(`${MOBILE_USER_AGENT}/(\\d+)`));

  if (!match) {
    return undefined;
  }

  return Number(match[1]);
};

export const MOBILE_SERVER_LIST_WIDTH = 72;

export const mobileClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connect'), version: z.number().int() }),
  z.object({ type: z.literal('voice-active'), active: z.boolean() }),
  z.object({
    type: z.literal('unread'),
    count: z.number().int().nonnegative(),
    mentioned: z.boolean()
  }),
  z.object({
    type: z.literal('connection'),
    state: z.enum(DESKTOP_CONNECTION_STATES)
  }),
  z.object({
    type: z.literal('server-list'),
    visible: z.boolean().nullable(),
    covered: z.boolean()
  }),
  z.object({ type: z.literal('leave-app') })
]);

export type TMobileClientMessage = z.infer<typeof mobileClientMessageSchema>;

export const MobileAppEvent = {
  HIDDEN_CHANGED: 'sharkord-mobile:hidden-changed',
  LEAVE_VOICE: 'sharkord-mobile:leave-voice',
  OPEN_CHANNEL_LIST: 'sharkord-mobile:open-channel-list',
  CLOSE_CHANNEL_LIST: 'sharkord-mobile:close-channel-list',
  BACK: 'sharkord-mobile:back'
} as const;

export type TMobileAppEventDetails = {
  [MobileAppEvent.HIDDEN_CHANGED]: boolean;
  [MobileAppEvent.LEAVE_VOICE]: undefined;
  [MobileAppEvent.OPEN_CHANNEL_LIST]: undefined;
  [MobileAppEvent.CLOSE_CHANNEL_LIST]: undefined;
  [MobileAppEvent.BACK]: undefined;
};
