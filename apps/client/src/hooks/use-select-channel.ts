import { setSelectedChannelId } from '@/features/server/channels/actions';
import { channelByIdSelector } from '@/features/server/channels/selectors';
import { useVoice } from '@/features/server/voice/hooks';
import { store } from '@/features/store';
import { LocalStorageKey, setLocalStorageItem } from '@/helpers/storage';
import { ChannelType } from '@sharkord/shared';
import { useCallback } from 'react';

// the single entry point for navigating to a channel, it also joins voice and
// remembers the last text channel, so never dispatch setSelectedChannelId directly
const useSelectChannel = () => {
  const { join } = useVoice();

  return useCallback(
    async (channelId: number) => {
      const state = store.getState();
      const channel = channelByIdSelector(state, channelId);

      if (!channel) return;

      setSelectedChannelId(channel.id);

      if (channel.type !== ChannelType.VOICE) {
        // persist selected channel for non-voice channels
        setLocalStorageItem(
          LocalStorageKey.LAST_SELECTED_CHANNEL,
          channel.id.toString()
        );
      } else {
        await join(channel.id);
      }
    },
    [join]
  );
};

export { useSelectChannel };
