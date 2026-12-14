type TVoiceControlsBridge = {
  join: (channelId: number) => Promise<boolean>;
  setMicMuted: (muted: boolean) => Promise<void>;
  setSoundMuted: (muted: boolean) => Promise<void>;
};

// settings, dialogs and plugin backgrounds live outside VoiceProvider.
let voiceControlsBridge: TVoiceControlsBridge | null = null;

const setVoiceControlsBridge = (bridge: TVoiceControlsBridge) => {
  voiceControlsBridge = bridge;
};

const clearVoiceControlsBridge = () => {
  voiceControlsBridge = null;
};

const getVoiceControlsBridge = () => voiceControlsBridge;

export {
  clearVoiceControlsBridge,
  getVoiceControlsBridge,
  setVoiceControlsBridge
};
