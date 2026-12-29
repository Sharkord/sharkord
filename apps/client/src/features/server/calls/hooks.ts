import type { IRootState } from '@/features/store';
import { useSelector } from 'react-redux';
import {
  activeCallSelector,
  incomingCallSelector,
  outgoingCallSelector,
  pendingCallsSelector
} from './selectors';

export const usePendingCalls = () => useSelector(pendingCallsSelector);

export const useActiveCall = () => useSelector(activeCallSelector);

export const useIncomingCall = () =>
  useSelector((state: IRootState) => incomingCallSelector(state));

export const useOutgoingCall = () =>
  useSelector((state: IRootState) => outgoingCallSelector(state));
