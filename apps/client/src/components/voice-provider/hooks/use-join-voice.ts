import { requestConfirmation } from '@/features/dialogs/actions';
import {
  channelByIdSelector,
  currentVoiceChannelIdSelector
} from '@/features/server/channels/selectors';
import { ownVoiceChannelIdElsewhereSelector } from '@/features/server/selectors';
import { joinVoice, leaveVoice } from '@/features/server/voice/actions';
import { store } from '@/features/store';
import type { RtpCapabilities } from 'mediasoup-client/types';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

const useJoinVoice = (
  init: (capabilities: RtpCapabilities, channelId: number) => Promise<void>
) => {
  const { t } = useTranslation('common');
  const joining = useRef(false);

  return useCallback(
    async (channelId: number) => {
      if (joining.current) return false;

      joining.current = true;

      try {
        const state = store.getState();
        const currentId = currentVoiceChannelIdSelector(state);

        if (currentId === channelId) return true;

        const voiceChannelIdElsewhere =
          ownVoiceChannelIdElsewhereSelector(state);

        // joining here ends the call on the other tab or device, so it has to be on purpose
        if (voiceChannelIdElsewhere) {
          const otherChannel = channelByIdSelector(
            state,
            voiceChannelIdElsewhere
          );

          const confirmed = await requestConfirmation({
            title: t('moveVoiceCallTitle'),
            message: t('moveVoiceCallMsg', { channel: otherChannel?.name }),
            confirmLabel: t('moveVoiceCallConfirm'),
            cancelLabel: t('cancel')
          });

          if (!confirmed) return false;
        }

        const response = await joinVoice(channelId);

        if (!response) return false;

        try {
          await init(response, channelId);

          return true;
        } catch {
          await leaveVoice({ reason: 'init_failed' });

          toast.error(t('common:failedInitVoiceConnection'));

          return false;
        }
      } finally {
        joining.current = false;
      }
    },
    [init, t]
  );
};

export { useJoinVoice };
