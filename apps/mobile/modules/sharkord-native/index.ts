import { type NativeModule, requireNativeModule } from 'expo';

export type TMediaRequest = {
  id: number;
  origin: string;
  audio: boolean;
  video: boolean;
};

type TSharkordNativeEvents = {
  onMediaRequest: (request: TMediaRequest) => void;
};

declare class SharkordNativeModule extends NativeModule<TSharkordNativeEvents> {
  answerMediaRequest: (id: number, isAllowed: boolean) => void;
  startVoiceService: (title: string, channelName: string) => void;
  stopVoiceService: () => void;
  refreshVoiceService: () => void;
  addVoiceLog: (message: string) => void;
  readVoiceLog: () => string;
  isBatteryUnrestricted: () => boolean;
  requestUnrestrictedBattery: () => void;
  clearServerData: (origin: string) => Promise<void>;
}

export const SharkordNative =
  requireNativeModule<SharkordNativeModule>('SharkordNative');
