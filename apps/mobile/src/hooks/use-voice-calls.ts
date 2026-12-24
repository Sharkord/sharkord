import { showDialog } from '@/helpers/dialog';
import type { TMobileServer } from '@/helpers/server-store';
import { dispatchToServer } from '@/helpers/server-webviews';
import { MobileAppEvent } from '@sharkord/shared';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SharkordNative } from '../../modules/sharkord-native';

const leaveCall = (serverId: string) => {
  dispatchToServer(serverId, MobileAppEvent.LEAVE_VOICE, undefined);
};

export const useVoiceCalls = (servers: TMobileServer[]) => {
  const { t } = useTranslation();
  const [callServerIds, setCallServerIds] = useState<string[]>([]);

  const calls = callServerIds.flatMap((id) => {
    const server = servers.find((candidate) => candidate.id === id);

    return server ? [server] : [];
  });

  const [firstCall, secondCall] = calls;
  const firstCallId = firstCall?.id;
  const firstCallName = firstCall?.name;
  const secondCallId = secondCall?.id;
  const secondCallName = secondCall?.name;

  const setInCall = useCallback((serverId: string, isInCall: boolean) => {
    setCallServerIds((current) => {
      if (current.includes(serverId) === isInCall) {
        return current;
      }

      return isInCall
        ? [...current, serverId]
        : current.filter((id) => id !== serverId);
    });
  }, []);

  useEffect(() => {
    try {
      if (firstCallName === undefined) {
        SharkordNative.stopVoiceService();

        return;
      }

      SharkordNative.startVoiceService(firstCallName, t('voiceCall'));
    } catch (error) {
      SharkordNative.addVoiceLog(`service: could not start, ${error}`);
    }
  }, [firstCallName, t]);

  useEffect(() => {
    if (firstCallId === undefined || secondCallId === undefined) return;

    const askWhichToKeep = async () => {
      const isLeavingFirst = await showDialog({
        title: t('callDialog.title', { name: firstCallName }),
        message: t('callDialog.message', { newName: secondCallName }),
        cancelLabel: t('callDialog.keep', { name: firstCallName }),
        confirmLabel: t('callDialog.leave', { name: firstCallName })
      });

      leaveCall(isLeavingFirst ? firstCallId : secondCallId);
    };

    askWhichToKeep();
  }, [firstCallId, firstCallName, secondCallId, secondCallName, t]);

  return { callServerIds, setInCall };
};
