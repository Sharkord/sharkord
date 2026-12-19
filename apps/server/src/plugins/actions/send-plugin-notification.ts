import {
  PLUGIN_NOTIFICATION_DATA_MAX_LENGTH,
  ServerEvents,
  type TPluginNotification
} from '@sharkord/shared';
import { invariant } from '../../utils/invariant';
import { pubsub } from '../../utils/pubsub';

const sendPluginNotification = (
  pluginId: string,
  userIds: number | number[],
  notification: TPluginNotification
) => {
  const { data } = notification;
  const serializedData = data === undefined ? '' : JSON.stringify(data);

  invariant(serializedData.length <= PLUGIN_NOTIFICATION_DATA_MAX_LENGTH, {
    code: 'BAD_REQUEST',
    message: `Notification data cannot exceed ${PLUGIN_NOTIFICATION_DATA_MAX_LENGTH} characters.`
  });

  pubsub.publishFor(userIds, ServerEvents.PLUGIN_NOTIFICATION, {
    pluginId,
    notification
  });
};

export { sendPluginNotification };
