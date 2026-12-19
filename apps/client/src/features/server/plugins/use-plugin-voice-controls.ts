import { getVoiceControlsBridge } from '@/components/voice-provider/controls-bridge';
import { useVolumeControl } from '@/components/voice-provider/volume-control-context';
import { usePushToTalkActive } from '@/features/app/hooks';
import { store } from '@/features/store';
import {
  ChannelPermission,
  ChannelType,
  Permission,
  type TPluginVoiceControls
} from '@sharkord/shared';
import { useCallback, useMemo } from 'react';
import {
  canUsePluginUiSelector,
  connectedSelector,
  mapStateToPluginState,
  visibleChannelByIdSelector
} from '../selectors';
import { userByIdSelector } from '../users/selectors';
import { leaveVoice } from '../voice/actions';
import { ownVoiceStateSelector } from '../voice/selectors';
import { usePluginId } from './plugin-id-context';

const usePluginVoiceControls = (): TPluginVoiceControls => {
  const pluginId = usePluginId();
  const pushToTalk = usePushToTalkActive();
  const { getVolume, setVolume, getUserVolumeKey, getUserScreenVolumeKey } =
    useVolumeControl();

  const available = useCallback(() => {
    const state = store.getState();

    return (
      !!pluginId &&
      connectedSelector(state) &&
      canUsePluginUiSelector(state, pluginId)
    );
  }, [pluginId]);

  const join = useCallback(
    async (channelId: number) => {
      const bridge = getVoiceControlsBridge();

      if (!bridge || !available() || !navigator.userActivation?.isActive)
        return false;

      const state = store.getState();
      const channel = visibleChannelByIdSelector(state, channelId);

      if (channel?.type !== ChannelType.VOICE || channel.isDm) return false;

      // check before switching so an inaccessible destination doesn't end the current call
      const { permissions, channelPermissions } = mapStateToPluginState(state);

      if (!permissions.includes(Permission.JOIN_VOICE_CHANNELS)) return false;
      if (!channelPermissions[channelId]?.includes(ChannelPermission.JOIN))
        return false;

      return bridge.join(channelId);
    },
    [available]
  );

  const leave = useCallback(async () => {
    if (available()) {
      await leaveVoice();
    }
  }, [available]);

  const setMicMuted = useCallback(
    async (muted: boolean) => {
      const bridge = getVoiceControlsBridge();

      if (!bridge || !available() || typeof muted !== 'boolean') return false;

      const state = store.getState();
      const { ownVoiceState, currentVoiceChannelId, channelPermissions } =
        mapStateToPluginState(state);

      if (ownVoiceState.micMuted === muted) return true;

      if (!muted) {
        if (!navigator.userActivation?.isActive || pushToTalk) return false;
        if (ownVoiceState.serverMuted || ownVoiceState.soundMuted) return false;
        if (
          currentVoiceChannelId &&
          !channelPermissions[currentVoiceChannelId]?.includes(
            ChannelPermission.SPEAK
          )
        )
          return false;
      }

      await bridge.setMicMuted(muted);

      const updated = ownVoiceStateSelector(store.getState());

      return updated.micMuted === muted;
    },
    [available, pushToTalk]
  );

  const setSoundMuted = useCallback(
    async (muted: boolean) => {
      const bridge = getVoiceControlsBridge();

      if (!bridge || !available() || typeof muted !== 'boolean') return false;

      const state = ownVoiceStateSelector(store.getState());

      if (state.soundMuted === muted) return true;
      if (!muted && !navigator.userActivation?.isActive) return false;

      await bridge.setSoundMuted(muted);

      const updated = ownVoiceStateSelector(store.getState());

      return updated.soundMuted === muted;
    },
    [available]
  );

  const volumeKey = useCallback(
    (userId: number, source?: 'mic' | 'screen') =>
      source === 'screen'
        ? getUserScreenVolumeKey(userId)
        : getUserVolumeKey(userId),
    [getUserScreenVolumeKey, getUserVolumeKey]
  );

  const getUserVolume = useCallback<TPluginVoiceControls['getUserVolume']>(
    (userId, source) => getVolume(volumeKey(userId, source)),
    [getVolume, volumeKey]
  );

  const setUserVolume = useCallback<TPluginVoiceControls['setUserVolume']>(
    (userId, volume, source) => {
      if (!available() || !Number.isFinite(volume)) return;

      const state = store.getState();

      if (!userByIdSelector(state, userId)) return;

      setVolume(volumeKey(userId, source), Math.min(100, Math.max(0, volume)));
    },
    [available, setVolume, volumeKey]
  );

  return useMemo(
    () => ({
      join,
      leave,
      setMicMuted,
      setSoundMuted,
      getUserVolume,
      setUserVolume
    }),
    [join, leave, setMicMuted, setSoundMuted, getUserVolume, setUserVolume]
  );
};

export { usePluginVoiceControls };
