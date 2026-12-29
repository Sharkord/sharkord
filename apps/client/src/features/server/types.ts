import {
  type TJoinedMessage,
  type TJoinedPublicUser,
  type TPluginPageParams,
  type TVoiceUserState
} from '@sharkord/shared';

export enum SoundType {
  MESSAGE_RECEIVED = 'message_received',
  MESSAGE_SENT = 'message_sent',
  SERVER_DISCONNECTED = 'server_disconnected',
  SERVER_RECONNECTING = 'server_reconnecting',
  SERVER_RECONNECTED = 'server_reconnected',

  OWN_USER_LEFT_VOICE_CHANNEL = 'own_user_left_voice_channel',
  OWN_USER_JOINED_VOICE_CHANNEL = 'own_user_joined_voice_channel',
  OWN_USER_MUTED_MIC = 'own_user_muted_mic',
  OWN_USER_UNMUTED_MIC = 'own_user_unmuted_mic',
  OWN_USER_MUTED_SOUND = 'own_user_muted_sound',
  OWN_USER_UNMUTED_SOUND = 'own_user_unmuted_sound',
  OWN_USER_STARTED_WEBCAM = 'own_user_started_webcam',
  OWN_USER_STOPPED_WEBCAM = 'own_user_stopped_webcam',
  OWN_USER_STARTED_SCREENSHARE = 'own_user_started_screenshare',
  OWN_USER_STOPPED_SCREENSHARE = 'own_user_stopped_screenshare',

  REMOTE_USER_JOINED_VOICE_CHANNEL = 'remote_user_joined_voice_channel',
  REMOTE_USER_LEFT_VOICE_CHANNEL = 'remote_user_left_voice_channel',
  REMOTE_USER_STARTED_SCREENSHARE = 'remote_user_started_screenshare',
  REMOTE_USER_STOPPED_SCREENSHARE = 'remote_user_stopped_screenshare',

  INCOMING_CALL = 'incoming_call',
  OUTGOING_CALL = 'outgoing_call'
}

export type TActivePluginPage = {
  pluginId: string;
  pageId: string;
  params?: TPluginPageParams;
};

export type TMessagesMap = {
  [conversationKey: string]: TJoinedMessage[];
};

export type TDisconnectInfo = {
  code: number;
  reason: string;
  wasClean: boolean;
  time: Date;
};

export type TVoiceUser = TJoinedPublicUser & {
  state: TVoiceUserState;
};

export type TVoiceReaction = {
  id: number;
  emoji: string;
};

export type TReconnectState = {
  attempt: number;
  maxAttempts: number;
  nextAttemptAt: number | null;
};
