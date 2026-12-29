import { z } from 'zod';
import { ChannelPermission, type TFile, type TSettings, type TUser } from '.';
import type { WithOptional } from './type-utils';

export enum StreamKind {
  AUDIO = 'audio',
  VIDEO = 'video',
  SCREEN = 'screen',
  SCREEN_AUDIO = 'screen_audio',
  EXTERNAL_VIDEO = 'external_video',
  EXTERNAL_AUDIO = 'external_audio'
}

export const PRODUCIBLE_STREAM_KINDS = [
  StreamKind.AUDIO,
  StreamKind.VIDEO,
  StreamKind.SCREEN,
  StreamKind.SCREEN_AUDIO
] as const;

export type TProducibleStreamKind = (typeof PRODUCIBLE_STREAM_KINDS)[number];

export const PAUSABLE_STREAM_KINDS = [
  StreamKind.VIDEO,
  StreamKind.SCREEN,
  StreamKind.SCREEN_AUDIO,
  StreamKind.EXTERNAL_VIDEO
] as const;

export type TPausableStreamKind = (typeof PAUSABLE_STREAM_KINDS)[number];

export type TExternalStreamTrackKind = 'audio' | 'video';

export type TExternalStreamTracks = {
  audio?: boolean;
  video?: boolean;
};

export type TStreamQualityLayer = {
  spatialLayer: number;
  label: string;
};

export type TStreamQuality =
  { mode: 'auto' } | { mode: 'layer'; spatialLayer: number };

export type TRemoteProducerIds = {
  remoteVideoIds: number[];
  remoteAudioIds: number[];
  remoteScreenIds: number[];
  remoteScreenAudioIds: number[];
  remoteExternalStreamIds: number[];
};

export type TPublicServerSettings = Pick<
  TSettings,
  | 'name'
  | 'description'
  | 'serverId'
  | 'storageUploadEnabled'
  | 'directMessagesEnabled'
  | 'storageQuota'
  | 'storageUploadMaxFileSize'
  | 'storageFileSharingInDirectMessages'
  | 'storageMaxAvatarSize'
  | 'storageMaxBannerSize'
  | 'storageMaxFilesPerMessage'
  | 'storageSpaceQuotaByUser'
  | 'storageOverflowAction'
  | 'enablePlugins'
  | 'enableLinkPreviews'
  | 'webRtcSimulcastEnabled'
  | 'enableSearch'
  | 'showWelcomeDialog'
  | 'storageSignedUrlsEnabled'
  | 'allowRecoveryCodes'
> & {
  webRtcMaxBitrate: number;
};

export type TMessageMediaMetadata = {
  kind: 'media';
  url: string;
  title?: string;
  description?: string;
  mediaType: 'image' | 'video' | 'audio';
  proxyUrl?: string;
};

export type TMessageOpenGraphMetadata = {
  kind: 'open_graph';
  url: string;
  title?: string;
  siteName?: string;
  description?: string;
  mediaType: string;
  images?: string[];
  videos?: string[];
  favicons?: string[];
};

export type TMessageMetadata =
  TMessageMediaMetadata | TMessageOpenGraphMetadata;

export enum UserStatus {
  ONLINE = 'online',
  IDLE = 'idle',
  OFFLINE = 'offline'
}

export type TOwnUser = WithOptional<TUser, 'identity'>;

export type TConnectionParams = {
  token: string;
};

export type TUserSessionLocation = {
  city: string | null;
  region: string | null;
  country: string | null;
  org: string | null;
  timezone: string | null;
};

export type TUserSession = {
  id: string;
  connectedAt: number;
  lastActiveAt: number;
  voiceChannelId: number | null;
  ip: string | null;
  location: TUserSessionLocation | null;
  os: string | null;
  device: string | null;
  browser: string | null;
  userAgent: string | null;
  clientVersion: string | null;
  desktopVersion: string | null;
};

export type TTempFile = {
  id: string;
  originalName: string;
  size: number;
  md5: string;
  path: string;
  extension: string;
  userId: number | null;
};

export type TServerInfo = Pick<
  TSettings,
  'serverId' | 'name' | 'description' | 'allowNewUsers'
> & {
  logo: TFile | null;
  version?: string;
  oidcEnabled: boolean;
  oidcDisableLocalLogin: boolean;
};

export enum OidcError {
  ACCESS_DENIED = 'access_denied',
  INVALID_STATE = 'invalid_state',
  EXPIRED = 'expired',
  RATE_LIMITED = 'rate_limited',
  REGISTRATION_CLOSED = 'registration_closed',
  SERVER_ERROR = 'server_error'
}

export type TWebAppManifest = {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: Array<{
    src: string;
    sizes: string;
    type: string;
    purpose?: string;
  }>;
};

export type TArtifact = {
  name: string;
  target: string;
  size: number;
  checksum: string;
};

export type TVersionInfo = {
  version: string;
  releaseDate: string;
  artifacts: TArtifact[];
};

export type TIpInfo = {
  ip: string;
  hostname: string;
  city: string;
  region: string;
  country: string;
  loc: string;
  org: string;
  postal: string;
  timezone: string;
};

export type TChannelPermissionsMap = Record<ChannelPermission, boolean>;

export type TChannelPermissionOverrides = {
  roles: { roleId: number; permissions: ChannelPermission[] }[];
  users: { userId: number; permissions: ChannelPermission[] }[];
};

export type TChannelUserPermissionsMap = Record<
  number,
  { channelId: number; permissions: TChannelPermissionsMap }
>;

export type TReadStateMap = Record<number, number>;

export type TThreadReadState = {
  unreadCount: number;
  hasUnreadMention: boolean;
};

export type TFollowedThreadsMap = Record<number, TThreadReadState>;

export type TThreadSummary = {
  replyCount: number;
  replyUserIds: number[];
};

export type TFollowedThread = TThreadSummary & {
  parentMessageId: number;
  channelId: number;
  userId: number | null;
  pluginId: string | null;
  content: string | null;
  lastReplyAt: number;
};

export type TThreadFollowUpdate = TThreadReadState & {
  parentMessageId: number;
  channelId: number;
  thread: TFollowedThread | null;
};

export type TDirectMessageConversation = {
  channelId: number;
  userId: number | null;
  pluginId: string | null;
  lastMessageAt: number;
  closedAt: number | null;
};

export type TCallType = 'voice' | 'video';

export type TCall = {
  channelId: number;
  callerId: number;
  calleeId: number;
  type: TCallType;
  startedAt: number;
};

export type TCallCancelReason = 'cancelled' | 'timeout' | 'disconnected';

export type TCallEndReason = 'ended';

export type TFileAccessToken = {
  id: number;
  token: string;
  expiresAt: number;
};

// createdAt alone is not unique, two messages sent in the same millisecond
// would straddle a page boundary and the second would never be returned
export type TMessagesCursor = {
  createdAt: number;
  id: number;
};

export const zMessagesCursor = z.object({
  createdAt: z.number(),
  id: z.number()
});

export const DEFAULT_PROFILE_COLOR = '#262626';

export const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export const INVITE_CODE_REGEX = /^[A-Za-z0-9_-]+$/;

// true only when the whole string is made of emoji characters (pictographs plus the
// joiners, variation selectors, skin tones and flag parts that compose them), so a unicode
// emoji is told apart from a custom emoji name without an exhaustive table and no other
// text can ride along with it
export const EMOJI_CHARACTER_REGEX =
  /^(?:\p{Extended_Pictographic}|\p{Emoji_Component})+$/u;

// standard emoji reactions are stored as the github shortcode the picker hands over ('fox'),
// not as the character, so the character test alone rejects every one of them
export const EMOJI_SHORTCODE_REGEX = /^[a-z0-9_+-]+$/;
