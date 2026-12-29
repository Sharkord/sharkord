import {
  ServerEvents,
  type TCall,
  type TCallCancelReason,
  type TCallEndReason
} from '@sharkord/shared';
import { pubsub } from '../utils/pubsub';

type TCallRecord = TCall & {
  status: 'ringing' | 'active';
  timeout?: ReturnType<typeof setTimeout>;
};

const CALL_RING_TIMEOUT_MS = 30_000;

const callsByChannel = new Map<number, TCallRecord>();

const toPublicCall = (record: TCallRecord): TCall => ({
  channelId: record.channelId,
  callerId: record.callerId,
  calleeId: record.calleeId,
  type: record.type,
  startedAt: record.startedAt
});

const clearRecordTimer = (record: TCallRecord) => {
  if (record.timeout) {
    clearTimeout(record.timeout);
    record.timeout = undefined;
  }
};

const removeCallRecord = (channelId: number) => {
  const record = callsByChannel.get(channelId);

  if (!record) return undefined;

  clearRecordTimer(record);
  callsByChannel.delete(channelId);

  return record;
};

const getPendingCallsForUser = (userId: number): TCall[] =>
  [...callsByChannel.values()]
    .filter(
      (record) =>
        record.status === 'ringing' &&
        (record.callerId === userId || record.calleeId === userId)
    )
    .map(toPublicCall);

const getRingingCallForChannel = (channelId: number): TCall | undefined => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'ringing') return undefined;

  return toPublicCall(record);
};

const getActiveCallForChannel = (channelId: number): TCall | undefined => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'active') return undefined;

  return toPublicCall(record);
};

const getCallForUser = (userId: number): TCall | undefined => {
  const record = [...callsByChannel.values()].find(
    (candidate) =>
      candidate.callerId === userId || candidate.calleeId === userId
  );

  return record ? toPublicCall(record) : undefined;
};

const expireRingingCall = (channelId: number) => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'ringing') return;

  removeCallRecord(channelId);

  pubsub.publishFor(
    [record.callerId, record.calleeId],
    ServerEvents.CALL_CANCELLED,
    {
      channelId,
      userId: record.callerId,
      reason: 'timeout'
    }
  );
};

const createRingingCall = (call: TCall): TCall => {
  const record: TCallRecord = {
    ...call,
    status: 'ringing'
  };

  record.timeout = setTimeout(
    () => expireRingingCall(call.channelId),
    CALL_RING_TIMEOUT_MS
  );
  record.timeout.unref?.();

  callsByChannel.set(call.channelId, record);

  pubsub.publishFor(
    [call.callerId, call.calleeId],
    ServerEvents.CALL_RINGING,
    call
  );

  return toPublicCall(record);
};

const acceptRingingCall = (
  channelId: number,
  calleeId: number
): TCall | undefined => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'ringing' || record.calleeId !== calleeId) {
    return undefined;
  }

  clearRecordTimer(record);
  record.status = 'active';

  pubsub.publishFor(
    [record.callerId, record.calleeId],
    ServerEvents.CALL_ACCEPTED,
    {
      channelId,
      userId: calleeId,
      type: record.type
    }
  );

  return toPublicCall(record);
};

const declineRingingCall = (channelId: number, calleeId: number): boolean => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'ringing' || record.calleeId !== calleeId) {
    return false;
  }

  removeCallRecord(channelId);

  pubsub.publishFor(
    [record.callerId, record.calleeId],
    ServerEvents.CALL_DECLINED,
    {
      channelId,
      userId: calleeId
    }
  );

  return true;
};

const cancelRingingCall = (
  channelId: number,
  userId: number,
  reason: TCallCancelReason
): boolean => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'ringing') return false;

  removeCallRecord(channelId);

  pubsub.publishFor(
    [record.callerId, record.calleeId],
    ServerEvents.CALL_CANCELLED,
    {
      channelId,
      userId,
      reason
    }
  );

  return true;
};

const endActiveCall = (
  channelId: number,
  reason: TCallEndReason = 'ended'
): boolean => {
  const record = callsByChannel.get(channelId);

  if (!record || record.status !== 'active') return false;

  removeCallRecord(channelId);

  pubsub.publishFor(
    [record.callerId, record.calleeId],
    ServerEvents.CALL_ENDED,
    {
      channelId,
      reason
    }
  );

  return true;
};

const cancelPendingCallsForUser = (
  userId: number,
  reason: TCallCancelReason
): void => {
  for (const record of [...callsByChannel.values()]) {
    if (
      record.status === 'ringing' &&
      (record.callerId === userId || record.calleeId === userId)
    ) {
      cancelRingingCall(record.channelId, userId, reason);
    }
  }
};

const clearCallsForTests = () => {
  for (const record of callsByChannel.values()) {
    clearRecordTimer(record);
  }

  callsByChannel.clear();
};

export {
  acceptRingingCall,
  cancelPendingCallsForUser,
  cancelRingingCall,
  clearCallsForTests,
  createRingingCall,
  declineRingingCall,
  endActiveCall,
  expireRingingCall,
  getActiveCallForChannel,
  getCallForUser,
  getPendingCallsForUser,
  getRingingCallForChannel
};
