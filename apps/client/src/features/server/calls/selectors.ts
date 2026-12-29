import type { IRootState } from '@/features/store';
import { createSelector } from '@reduxjs/toolkit';
import { ownUserIdSelector } from '../users/selectors';

export const pendingCallsSelector = (state: IRootState) =>
  state.server.pendingCalls;

export const activeCallSelector = (state: IRootState) =>
  state.server.activeCall;

export const incomingCallSelector = createSelector(
  [pendingCallsSelector, ownUserIdSelector],
  (calls, ownUserId) => calls.find((call) => call.calleeId === ownUserId)
);

export const outgoingCallSelector = createSelector(
  [pendingCallsSelector, ownUserIdSelector],
  (calls, ownUserId) => calls.find((call) => call.callerId === ownUserId)
);
