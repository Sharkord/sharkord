import { ask } from '@/helpers/ask';
import { getOrigin } from '@/helpers/navigation';
import type { TMobileServer } from '@/helpers/server-store';
import { i18n } from '@/i18n';
import { useEventListener } from 'expo';
import { useCallback } from 'react';
import { PermissionsAndroid, type Permission } from 'react-native';
import {
  SharkordNative,
  type TMediaRequest
} from '../../modules/sharkord-native';

const { PERMISSIONS, RESULTS } = PermissionsAndroid;

const askServerAccess = (name: string) =>
  ask({
    title: i18n.t('mediaDialog.title', { name }),
    message: i18n.t('mediaDialog.message', { name }),
    no: i18n.t('mediaDialog.deny'),
    yes: i18n.t('mediaDialog.allow')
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
  allowMedia: (serverId: string) => void
) => {
  const isAllowed = useCallback(
    async ({ origin, audio, video }: TMediaRequest) => {
      const requestOrigin = getOrigin(origin);
      const server = servers.find(({ url }) => url === requestOrigin);

      if (!server) {
        return false;
      }

      if (!server.isMediaAllowed) {
        if (!(await askServerAccess(server.name))) {
          return false;
        }

        allowMedia(server.id);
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
        ({ isMediaAllowed }) => isMediaAllowed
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
