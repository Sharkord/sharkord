import type { TPinnedCard } from '@/components/channel-view/voice/hooks/use-pin-card-controller';
import {
  assertVoiceChatClose,
  openVoiceChatSidebar
} from '@/features/app/actions';
import {
  closeVoiceChatOnLeaveSelector,
  pushToTalkSelectedSelector,
  voiceChatFollowsVoiceSelector,
  voiceChatSidebarDataSelector
} from '@/features/app/selectors';
import { store } from '@/features/store';
import { voiceLogger } from '@/helpers/browser-logger';
import { playSound } from '@/helpers/sounds';
import {
  LocalStorageKey,
  setLocalStorageItem,
  setLocalStorageItemBool
} from '@/helpers/storage';
import { i18n } from '@/i18n';
import { getTRPCClient } from '@/lib/trpc';
import {
  getTrpcError,
  type TExternalStream,
  type TVoiceChannelState,
  type TVoiceUserState
} from '@sharkord/shared';
import type { RtpCapabilities } from 'mediasoup-client/types';
import { toast } from 'sonner';
import {
  setCurrentVoiceChannelId,
  setSelectedChannelId
} from '../channels/actions';
import {
  currentVoiceChannelIdSelector,
  selectedChannelIdSelector
} from '../channels/selectors';
import { serverSliceActions } from '../slice';
import { SoundType } from '../types';
import { ownUserIdSelector } from '../users/selectors';
import { ownVoiceStateSelector } from './selectors';
import { VOICE_REACTION_DURATION_MS } from './statics';

let joiningVoiceChannelId: number | undefined;

const syncOwnServerMute = (
  userId: number,
  newState: Partial<TVoiceUserState>
): void => {
  const state = store.getState();
  const ownUserId = ownUserIdSelector(state);
  const ownVoiceState = ownVoiceStateSelector(state);

  if (userId !== ownUserId) return;
  if (newState.serverMuted === undefined) return;
  if (newState.serverMuted === ownVoiceState.serverMuted) return;

  if (newState.serverMuted) {
    updateOwnVoiceState({ serverMuted: true, micMuted: true });

    return;
  }

  updateOwnVoiceState({ serverMuted: false });
};

export const setUserSpeaking = (userId: number, speaking: boolean) =>
  store.dispatch(serverSliceActions.setUserSpeaking({ userId, speaking }));

export const addUserToVoiceChannel = (
  userId: number,
  channelId: number,
  voiceState: TVoiceUserState
): void => {
  const state = store.getState();
  const ownUserId = ownUserIdSelector(state);
  const currentChannelId = currentVoiceChannelIdSelector(state);

  store.dispatch(
    serverSliceActions.addUserToVoiceChannel({
      userId,
      channelId,
      state: voiceState
    })
  );

  syncOwnServerMute(userId, voiceState);

  if (userId !== ownUserId && channelId === currentChannelId) {
    playSound(SoundType.REMOTE_USER_JOINED_VOICE_CHANNEL);
  }
};

const clearLocalVoiceSession = (): void => {
  const state = store.getState();

  const selectedChannelId = selectedChannelIdSelector(state);
  const currentVoiceChannelId = currentVoiceChannelIdSelector(state);
  const closeVoiceChatOnLeave = closeVoiceChatOnLeaveSelector(state);

  voiceLogger.info('session: clearing local voice session', {
    selectedChannelId,
    currentVoiceChannelId
  });

  if (selectedChannelId === currentVoiceChannelId) {
    setSelectedChannelId(undefined);
  }

  if (currentVoiceChannelId && closeVoiceChatOnLeave) {
    assertVoiceChatClose(currentVoiceChannelId);
  }

  setCurrentVoiceChannelId(undefined);
  updateOwnVoiceState({ webcamEnabled: false, sharingScreen: false });
  setPinnedCard(undefined);
};

export const removeUserFromVoiceChannel = (
  userId: number,
  channelId: number
): void => {
  const state = store.getState();
  const ownUserId = ownUserIdSelector(state);
  const currentChannelId = currentVoiceChannelIdSelector(state);

  store.dispatch(
    serverSliceActions.removeUserFromVoiceChannel({ userId, channelId })
  );

  if (channelId !== currentChannelId) return;

  // the server took us out of this call rather than the other way round: the channel was
  // deleted, its category was, or the runtime was destroyed. without this the call ends but
  // the app goes on showing the user as connected to a channel that no longer exists
  if (userId === ownUserId) {
    // the server ends the user's previous session in this channel while joining it again
    // (a reconnect, or the call taken over from another device), which is not a kick
    if (joiningVoiceChannelId === channelId) return;

    voiceLogger.info('session: removed from voice by the server', {
      channelId
    });

    clearLocalVoiceSession();

    return;
  }

  playSound(SoundType.REMOTE_USER_LEFT_VOICE_CHANNEL);
};

export const addExternalStreamToVoiceChannel = (
  channelId: number,
  streamId: number,
  stream: TExternalStream
): void => {
  store.dispatch(
    serverSliceActions.addExternalStreamToChannel({
      channelId,
      streamId,
      stream
    })
  );
};

export const updateExternalStreamInVoiceChannel = (
  channelId: number,
  streamId: number,
  stream: TExternalStream
): void => {
  store.dispatch(
    serverSliceActions.updateExternalStreamInChannel({
      channelId,
      streamId,
      stream
    })
  );
};

export const removeExternalStreamFromVoiceChannel = (
  channelId: number,
  streamId: number
): void => {
  store.dispatch(
    serverSliceActions.removeExternalStreamFromChannel({
      channelId,
      streamId
    })
  );
};

export const updateVoiceUserState = (
  userId: number,
  channelId: number,
  newState: Partial<TVoiceUserState>
): void => {
  const state = store.getState();
  const ownUserId = ownUserIdSelector(state);
  const currentChannelId = currentVoiceChannelIdSelector(state);

  if (userId !== ownUserId && channelId === currentChannelId) {
    const currentUserState = state.server.voiceMap[channelId]?.users[userId];

    if (newState.sharingScreen === true && !currentUserState?.sharingScreen) {
      playSound(SoundType.REMOTE_USER_STARTED_SCREENSHARE);
    } else if (
      newState.sharingScreen === false &&
      currentUserState?.sharingScreen
    ) {
      playSound(SoundType.REMOTE_USER_STOPPED_SCREENSHARE);
    }
  }

  store.dispatch(
    serverSliceActions.updateVoiceUserState({ userId, channelId, newState })
  );

  if (channelId === currentChannelId) {
    syncOwnServerMute(userId, newState);
  }
};

export const updateVoiceChannelState = (
  channelId: number,
  channelState: TVoiceChannelState
): void => {
  store.dispatch(
    serverSliceActions.updateVoiceChannelState({ channelId, channelState })
  );
};

let nextVoiceReactionId = 0;

export const showVoiceReaction = (userId: number, emoji: string): void => {
  const id = ++nextVoiceReactionId;

  store.dispatch(
    serverSliceActions.addVoiceReaction({ userId, reaction: { id, emoji } })
  );

  setTimeout(() => {
    store.dispatch(
      serverSliceActions.removeVoiceReaction({ userId, reactionId: id })
    );
  }, VOICE_REACTION_DURATION_MS);
};

export const updateOwnVoiceState = (
  newState: Partial<TVoiceUserState>
): void => {
  store.dispatch(serverSliceActions.updateOwnVoiceState(newState));
};

export const joinVoice = async (
  channelId: number
): Promise<RtpCapabilities | undefined> => {
  const state = store.getState();
  const currentChannelId = currentVoiceChannelIdSelector(state);
  const voiceChatFollowsVoice = voiceChatFollowsVoiceSelector(state);
  // read before leaving the previous channel, which may close the sidebar
  const { isOpen: isVoiceChatOpen } = voiceChatSidebarDataSelector(state);

  if (channelId === currentChannelId) {
    // already in the desired channel
    return undefined;
  }

  if (currentChannelId) {
    // is already in a voice channel, leave it first
    await leaveVoice({ reason: 'switch_channel' });
  }

  setCurrentVoiceChannelId(channelId);

  if (voiceChatFollowsVoice && isVoiceChatOpen) {
    openVoiceChatSidebar(channelId);
  }

  return requestVoiceJoin(channelId);
};

export const requestVoiceJoin = async (
  channelId: number
): Promise<RtpCapabilities | undefined> => {
  const state = store.getState();
  const { micMuted: storedMicMuted, soundMuted } = ownVoiceStateSelector(state);
  const pushToTalkSelected = pushToTalkSelectedSelector(state);

  const micMuted = storedMicMuted || pushToTalkSelected;

  if (micMuted !== storedMicMuted) {
    updateOwnVoiceState({ micMuted });
  }

  voiceLogger.info('session: join requested', {
    channelId,
    micMuted,
    soundMuted
  });

  joiningVoiceChannelId = channelId;

  try {
    const client = getTRPCClient();

    const { routerRtpCapabilities } = await client.voice.join.mutate({
      channelId,
      state: { micMuted, soundMuted }
    });

    voiceLogger.info('session: joined', { channelId });

    return routerRtpCapabilities;
  } catch (error) {
    voiceLogger.error('session: join failed', error, { channelId });
    clearLocalVoiceSession();

    toast.error(getTrpcError(error, i18n.t('common:failedJoinVoiceChannel')));
  } finally {
    joiningVoiceChannelId = undefined;
  }

  return undefined;
};

export type TLeaveVoiceReason =
  | 'user_disconnect_button'
  | 'switch_channel'
  | 'init_failed'
  | 'mobile_app'
  | 'unknown';

export const leaveVoice = async (options?: {
  reason?: TLeaveVoiceReason;
}): Promise<void> => {
  const state = store.getState();
  const currentChannelId = currentVoiceChannelIdSelector(state);
  const selectedChannelId = selectedChannelIdSelector(state);
  const reason = options?.reason ?? 'unknown';

  if (!currentChannelId) {
    voiceLogger.info('session: leave requested with no active channel', {
      reason
    });
    return;
  }

  voiceLogger.info('session: leave requested', {
    reason,
    channelId: currentChannelId,
    selectedChannelId
  });

  clearLocalVoiceSession();

  try {
    const client = getTRPCClient();

    await client.voice.leave.mutate();
    playSound(SoundType.OWN_USER_LEFT_VOICE_CHANNEL);
  } catch (error) {
    voiceLogger.error('session: leave failed', error, {
      channelId: currentChannelId
    });
    toast.error(getTrpcError(error, i18n.t('common:failedLeaveVoiceChannel')));
  }
};

export const setVoiceMoveTargetChannelId = (
  channelId: number | undefined
): void => {
  store.dispatch(serverSliceActions.setVoiceMoveTargetChannelId(channelId));
};

export const setPinnedCard = (pinnedCard: TPinnedCard | undefined): void => {
  store.dispatch(serverSliceActions.setPinnedCard(pinnedCard));
};

export const setHideNonVideoParticipants = (value: boolean): void => {
  store.dispatch(serverSliceActions.setHideNonVideoParticipants(value));

  try {
    setLocalStorageItem(
      LocalStorageKey.HIDE_NON_VIDEO_PARTICIPANTS,
      String(value)
    );
  } catch (error) {
    console.error('Failed to save voice options:', error);
  }
};

export const setShowUserBannersInVoice = (value: boolean): void => {
  store.dispatch(serverSliceActions.setShowUserBannersInVoice(value));

  try {
    setLocalStorageItemBool(
      LocalStorageKey.VOICE_CHAT_SHOW_USER_BANNERS,
      value
    );
  } catch (error) {
    console.error('Failed to save voice options:', error);
  }
};

export const setHideOwnScreenShare = (value: boolean): void => {
  store.dispatch(serverSliceActions.setHideOwnScreenShare(value));

  try {
    setLocalStorageItemBool(LocalStorageKey.HIDE_OWN_SCREEN_SHARE, value);
  } catch (error) {
    console.error('Failed to save voice options:', error);
  }
};

export const setAlwaysShowVoiceControls = (value: boolean): void => {
  store.dispatch(serverSliceActions.setAlwaysShowVoiceControls(value));

  try {
    setLocalStorageItemBool(LocalStorageKey.ALWAYS_SHOW_VOICE_CONTROLS, value);
  } catch (error) {
    console.error('Failed to save voice options:', error);
  }
};
