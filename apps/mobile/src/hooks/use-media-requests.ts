import { showDialog } from '@/helpers/dialog';
import { getOrigin } from '@/helpers/navigation';
import type { TMobileServer } from '@/helpers/server-store';
import type { TMediaKind } from '@/hooks/use-servers';
import { i18n } from '@/i18n';
import { useEventListener } from 'expo';
import { useCallback } from 'react';
import { PermissionsAndroid, type Permission } from 'react-native';
import {
  SharkordNative,
  type TMediaRequest
} from '../../modules/sharkord-native';

const { PERMISSIONS, RESULTS } = PermissionsAndroid;

const askServerAccess = (name: string, kind: TMediaKind) =>
  showDialog({
    title: i18n.t(`mediaDialog.${kind}.title`, { name }),
    message: i18n.t(`mediaDialog.${kind}.message`, { name }),
    confirmLabel: i18n.t('mediaDialog.allow'),
    cancelLabel: i18n.t('mediaDialog.deny')
  });

const ensurePermission = async (permission: Permission) => {
  if (await PermissionsAndroid.check(permission)) {
    return true;
  }

  const result = await PermissionsAndroid.request(permission);

  return result === RESULTS.GRANTED;
};

export const useMediaRequests = (
  servers: TMobileServer[],
  allowMedia: (serverId: string, kind: TMediaKind) => void
) => {
  const isAllowed = useCallback(
    async ({ origin, audio, video }: TMediaRequest) => {
      const requestOrigin = getOrigin(origin);
      const server = servers.find(({ url }) => url === requestOrigin);

      if (!server) {
        return false;
      }

      const { id, name, isMicrophoneAllowed, isCameraAllowed } = server;

      if (audio && !isMicrophoneAllowed) {
        if (!(await askServerAccess(name, 'microphone'))) {
          return false;
        }

        allowMedia(id, 'microphone');
      }

      if (video && !isCameraAllowed) {
        if (!(await askServerAccess(name, 'camera'))) {
          return false;
        }

        allowMedia(id, 'camera');
      }

      if (audio && !(await ensurePermission(PERMISSIONS.RECORD_AUDIO))) {
        return false;
      }

      if (video && !(await ensurePermission(PERMISSIONS.CAMERA))) {
        return false;
      }

      return true;
    },
    [servers, allowMedia]
  );

  const handleRequest = useCallback(
    async (request: TMediaRequest) => {
      let isGranted = false;
      const isFirstRequest = !servers.some(
        ({ isMicrophoneAllowed, isCameraAllowed }) =>
          isMicrophoneAllowed || isCameraAllowed
      );

      try {
        isGranted = await isAllowed(request);

        SharkordNative.refreshVoiceService();
      } catch (error) {
        console.error(error);
      }

      SharkordNative.answerMediaRequest(request.id, isGranted);

      if (!isGranted || !isFirstRequest) return;

      try {
        await PermissionsAndroid.request(PERMISSIONS.POST_NOTIFICATIONS);
      } catch (error) {
        console.error(error);
      }
    },
    [isAllowed, servers]
  );

  useEventListener(SharkordNative, 'onMediaRequest', handleRequest);
};
