import type { StreamKind, TStreamQuality } from '@sharkord/shared';

export type TDevices = {
  input: {
    deviceId: string | undefined;
    autoGainControl: boolean;
    echoCancellation: boolean;
    noiseSuppression: boolean;
  };
  playback: {
    deviceId: string | undefined;
  };
  webcam: {
    deviceId: string | undefined;
    resolution: Resolution;
    framerate: number;
  };
  screen: {
    resolution: Resolution;
    framerate: number;
    audio: boolean;
  };
};

export enum Resolution {
  '2160p' = '2160p',
  '1440p' = '1440p',
  '1080p' = '1080p',
  '720p' = '720p',
  '480p' = '480p',
  '360p' = '360p',
  '240p' = '240p',
  '144p' = '144p'
}

export enum VideoCodec {
  AUTO = 'auto',
  VP8 = 'video/VP8',
  VP9 = 'video/VP9',
  H264 = 'video/H264',
  H264_HIGH = 'video/H264-high',
  AV1 = 'video/AV1'
}

export enum ScreenCursor {
  ALWAYS = 'always',
  MOTION = 'motion',
  NEVER = 'never'
}

export enum ScreenContentHint {
  DETAIL = 'detail',
  MOTION = 'motion'
}

export enum ScreenDegradationPreference {
  AUTO = 'auto',
  BALANCED = 'balanced',
  MAINTAIN_FRAMERATE = 'maintain-framerate',
  MAINTAIN_RESOLUTION = 'maintain-resolution'
}

export enum MicMode {
  OPEN = 'open',
  PUSH_TO_TALK = 'push-to-talk'
}

export enum NoiseSuppression {
  NONE = 'none',
  STANDARD = 'standard',
  RNNOISE = 'rnnoise',
  DTLN = 'dtln'
}

export type TDeviceSettings = {
  microphoneId: string | undefined;
  playbackId: string | undefined;
  webcamId: string | undefined;
  webcamResolution: Resolution;
  webcamFramerate: number;
  echoCancellation: boolean;
  noiseSuppression: NoiseSuppression;
  autoGainControl: boolean;
  noiseGateEnabled: boolean;
  noiseGateThresholdDb: number;
  stereoInput: boolean;
  microphoneBitrate: number;
  shareSystemAudio: boolean;
  restrictOwnAudio: boolean;
  suppressLocalAudioPlayback: boolean;
  mirrorOwnVideo: boolean;
  simulcastEnabled: boolean;
  screenResolution: Resolution;
  screenFramerate: number;
  screenCodec: VideoCodec;
  screenBitrate: number;
  screenAudioBitrate: number;
  screenCursor: ScreenCursor;
  screenContentHint: ScreenContentHint;
  screenDegradationPreference: ScreenDegradationPreference;
};

export type TRemoteUserStreamKinds =
  | StreamKind.AUDIO
  | StreamKind.VIDEO
  | StreamKind.SCREEN
  | StreamKind.SCREEN_AUDIO;

export type TRemoteStreams = {
  [userId: number]: {
    [StreamKind.AUDIO]: MediaStream | undefined;
    [StreamKind.VIDEO]: MediaStream | undefined;
    [StreamKind.SCREEN]: MediaStream | undefined;
    [StreamKind.SCREEN_AUDIO]: MediaStream | undefined;
  };
};

export type TConversation = {
  channelId: number;
  parentMessageId?: number;
};

export type TConversationKey = `channel:${number}` | `thread:${number}`;

export type TThreadTarget = Required<TConversation>;

export type TMessageJumpToTarget = {
  channelId: number;
  parentMessageId?: number;
  messageId: number;
  isDm: boolean;
  highlightTime?: number;
};

export type TReplyTarget = {
  userId: number | null;
  pluginId: string | null;
};

export type { TStreamQuality };
