import { useSelector } from 'react-redux';
import { hasServerAlertsSelector, serverAlertsSelector } from './selectors';

export const useServerAlerts = () => useSelector(serverAlertsSelector);

export const useHasServerAlerts = () => useSelector(hasServerAlertsSelector);
