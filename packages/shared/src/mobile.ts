import { z } from 'zod';
import { DESKTOP_CONNECTION_STATES } from './desktop';

// the app adds this to the user agent, it is how the client finds out where it runs
export const MOBILE_USER_AGENT = 'SharkordMobile';

// how much of the screen the app's server list takes when it slides in next to the client
export const MOBILE_SERVER_LIST_WIDTH = 72;

export const mobileClientMessageSchema = z.discriminatedUnion('type', [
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
    visible: z.boolean().nullable()
  })
]);

export type TMobileClientMessage = z.infer<typeof mobileClientMessageSchema>;

export const MobileAppEvent = {
  HIDDEN_CHANGED: 'sharkord-mobile:hidden-changed',
  LEAVE_VOICE: 'sharkord-mobile:leave-voice',
  OPEN_CHANNEL_LIST: 'sharkord-mobile:open-channel-list',
  CLOSE_CHANNEL_LIST: 'sharkord-mobile:close-channel-list'
} as const;

export type TMobileAppEventDetails = {
  [MobileAppEvent.HIDDEN_CHANGED]: boolean;
  [MobileAppEvent.LEAVE_VOICE]: undefined;
  [MobileAppEvent.OPEN_CHANNEL_LIST]: undefined;
  [MobileAppEvent.CLOSE_CHANNEL_LIST]: undefined;
};
