import { useAudioLevel } from '@/components/channel-view/voice/hooks/use-audio-level';
import { VoiceProviderContext } from '@/components/voice-provider';
import type { IRootState } from '@/features/store';
import { StreamKind } from '@sharkord/shared';
import { useContext, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useIsOwnUser } from '../users/hooks';
import {
  alwaysShowVoiceControlsSelector,
  hideNonVideoParticipantsSelector,
  hideOwnScreenShareSelector,
  ownVoiceStateSelector,
  pinnedCardSelector,
  showUserBannersInVoiceSelector,
  voiceChannelActiveSinceSelector,
  voiceChannelAudioExternalStreamsSelector,
  voiceChannelExternalStreamsListSelector,
  voiceMoveTargetChannelIdSelector,
  voiceReactionsSelector
} from './selectors';

export const useVoiceChannelExternalStreamsList = (channelId: number) =>
  useSelector((state: IRootState) =>
    voiceChannelExternalStreamsListSelector(state, channelId)
  );

export const useVoiceChannelActiveSince = (channelId: number) =>
  useSelector((state: IRootState) =>
    voiceChannelActiveSinceSelector(state, channelId)
  );

export const useVoiceChannelAudioExternalStreams = (channelId: number) =>
  useSelector((state: IRootState) =>
    voiceChannelAudioExternalStreamsSelector(state, channelId)
  );

export const useVoice = () => {
  const context = useContext(VoiceProviderContext);

  if (!context) {
    throw new Error(
      'useVoice must be used within a MediasoupProvider component'
    );
  }

  return context;
};

export const useOwnVoiceState = () => useSelector(ownVoiceStateSelector);

export const usePinnedCard = () => useSelector(pinnedCardSelector);

export const useVoiceMoveTargetChannelId = () =>
  useSelector(voiceMoveTargetChannelIdSelector);

export const useVoiceReactions = (userId: number) =>
  useSelector((state: IRootState) => voiceReactionsSelector(state, userId));

export const useHideNonVideoParticipants = () =>
  useSelector(hideNonVideoParticipantsSelector);

export const useShowUserBannersInVoice = () =>
  useSelector(showUserBannersInVoiceSelector);

export const useHideOwnScreenShare = () =>
  useSelector(hideOwnScreenShareSelector);

export const useAlwaysShowVoiceControls = () =>
  useSelector(alwaysShowVoiceControlsSelector);

export const useSpeakingState = (userId: number | undefined) => {
  const { remoteUserStreams, localAudioStream } = useVoice();
  const isOwnUser = useIsOwnUser(userId ?? null);

  const audioStream = useMemo(() => {
    if (userId === undefined) return undefined;

    if (isOwnUser) return localAudioStream;

    return remoteUserStreams[userId]?.[StreamKind.AUDIO];
  }, [remoteUserStreams, userId, isOwnUser, localAudioStream]);

  const { micMuted, serverMuted } = useOwnVoiceState();
  const { isSpeaking, speakingEffectClass } = useAudioLevel(audioStream);

  const isOwnUserAndSpeaking =
    isOwnUser && isSpeaking && !micMuted && !serverMuted;
  const isActivelySpeaking = isOwnUserAndSpeaking || (!isOwnUser && isSpeaking);

  return { isActivelySpeaking, speakingEffectClass };
};
