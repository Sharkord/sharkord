import type { IRootState } from '@/features/store';
import { createSelector } from '@reduxjs/toolkit';

export const serverAlertsSelector = (state: IRootState) => state.server.alerts;

export const hasServerAlertsSelector = createSelector(
  [serverAlertsSelector],
  (alerts) => Object.keys(alerts).length > 0
);
