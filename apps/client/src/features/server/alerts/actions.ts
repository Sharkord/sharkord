import { store } from '@/features/store';
import type { TServerAlerts } from '@sharkord/shared';
import { serverSliceActions } from '../slice';

export const setServerAlerts = (alerts: TServerAlerts) => {
  store.dispatch(serverSliceActions.setServerAlerts(alerts));
};
