import { useDevices } from '@/components/devices-provider/hooks/use-devices';
import { store } from '@/features/store';
import type { TPluginVoiceDevice, TPluginVoiceDevices } from '@sharkord/shared';
import { useCallback, useMemo } from 'react';
import { canUsePluginUiSelector, connectedSelector } from '../selectors';
import { usePluginId } from './plugin-id-context';

const deviceOptions = (devices: (MediaDeviceInfo | undefined)[]) => {
  const options: TPluginVoiceDevice[] = [];

  for (const device of devices) {
    if (!device?.deviceId) continue;

    options.push({ deviceId: device.deviceId, label: device.label });
  }

  return options;
};

const usePluginVoiceDevices = (): TPluginVoiceDevices => {
  const pluginId = usePluginId();

  const {
    loading,
    devices,
    inputDevices,
    playbackDevices,
    saveDevices,
    loadDevices
  } = useDevices();

  const { microphoneId, playbackId } = devices;

  const microphones = useMemo(
    () => deviceOptions(inputDevices),
    [inputDevices]
  );

  const outputs = useMemo(
    () => deviceOptions(playbackDevices),
    [playbackDevices]
  );

  const selectDevice = useCallback(
    (key: 'microphoneId' | 'playbackId', deviceId: string) => {
      if (!pluginId || loading || !navigator.userActivation?.isActive) {
        return false;
      }

      const state = store.getState();

      if (
        !connectedSelector(state) ||
        !canUsePluginUiSelector(state, pluginId)
      ) {
        {
          return false;
        }
      }

      const choices = key === 'microphoneId' ? inputDevices : playbackDevices;

      if (
        !deviceId ||
        !choices.some((device) => device?.deviceId === deviceId)
      ) {
        return false;
      }

      saveDevices({ [key]: deviceId });

      return true;
    },
    [pluginId, loading, inputDevices, playbackDevices, saveDevices]
  );

  const setMicrophone = useCallback(
    (deviceId: string) => selectDevice('microphoneId', deviceId),
    [selectDevice]
  );
  const setPlayback = useCallback(
    (deviceId: string) => selectDevice('playbackId', deviceId),
    [selectDevice]
  );

  return useMemo(
    () => ({
      loading,
      microphones,
      playbackDevices: outputs,
      microphoneId,
      playbackId,
      setMicrophone,
      setPlayback,
      refresh: loadDevices
    }),
    [
      loading,
      microphones,
      outputs,
      microphoneId,
      playbackId,
      setMicrophone,
      setPlayback,
      loadDevices
    ]
  );
};

export { usePluginVoiceDevices };
