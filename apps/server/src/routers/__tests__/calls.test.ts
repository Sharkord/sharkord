import { Permission, ServerEvents } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { createFakeSocket, initTest } from '../../__tests__/helpers';
import { tdb } from '../../__tests__/setup';
import { rolePermissions, settings } from '../../db/schema';
import { expireRingingCall, getCallForUser } from '../../helpers/calls';
import { VoiceRuntime } from '../../runtimes/voice';
import { pubsub } from '../../utils/pubsub';
import { handleSocketClose } from '../../utils/wss';

// seeded dm between user 3 (usera) and user 4 (userb)
const DM_CHANNEL_ID = 3;
const CALLER_ID = 3;
const CALLEE_ID = 4;
const OUTSIDER_ID = 2;
const VOICE_CHANNEL_ID = 2;

const connect = async (userId: number) => {
  const socket = createFakeSocket();
  const { caller, initialData } = await initTest(userId, { socket });

  return { socket, caller, initialData };
};

const collect = <TEvent extends ServerEvents>(
  userId: number,
  event: TEvent
) => {
  const received: unknown[] = [];
  const subscription = pubsub.subscribeFor(userId, event).subscribe({
    next: (payload) => received.push(payload)
  });

  return {
    received,
    stop: () => subscription.unsubscribe()
  };
};

const removeDefaultVoicePermission = () =>
  tdb
    .delete(rolePermissions)
    .where(
      and(
        eq(rolePermissions.roleId, 2),
        eq(rolePermissions.permission, Permission.JOIN_VOICE_CHANNELS)
      )
    );

describe('calls router', () => {
  describe('start', () => {
    test('should ring both participants and expose the call on join', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      const callerEvents = collect(CALLER_ID, ServerEvents.CALL_RINGING);
      const calleeEvents = collect(CALLEE_ID, ServerEvents.CALL_RINGING);

      try {
        const call = await caller.calls.start({
          channelId: DM_CHANNEL_ID,
          type: 'video'
        });

        expect(call).toEqual({
          channelId: DM_CHANNEL_ID,
          callerId: CALLER_ID,
          calleeId: CALLEE_ID,
          type: 'video',
          startedAt: expect.any(Number)
        });
        expect(callerEvents.received).toEqual([call]);
        expect(calleeEvents.received).toEqual([call]);

        const { initialData: calleeData } = await initTest(CALLEE_ID);
        expect(calleeData.calls).toEqual([call]);

        const { initialData: callerData } = await initTest(CALLER_ID);
        expect(callerData.calls).toEqual([call]);
      } finally {
        callerEvents.stop();
        calleeEvents.stop();
      }
    });

    test('should refuse a channel that is not a direct message', async () => {
      const { caller } = await connect(CALLER_ID);

      await expect(
        caller.calls.start({ channelId: VOICE_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('Calls are only available in direct messages');
    });

    test('should refuse someone who is not a participant in the dm', async () => {
      const { caller } = await connect(OUTSIDER_ID);

      await expect(
        caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('You are not a participant in this DM channel');
    });

    test('should refuse when direct messages are disabled', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      await tdb.update(settings).set({ directMessagesEnabled: false });

      await expect(
        caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('Direct messages are disabled on this server');
    });

    test('should refuse when the callee is offline', async () => {
      const { caller } = await connect(CALLER_ID);

      await expect(
        caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('User is offline');
    });

    test('should refuse when the caller lacks the voice permission', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      await removeDefaultVoicePermission();

      await expect(
        caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('Insufficient permissions');
    });

    test('should refuse when the caller is already in a call', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await expect(
        caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('You are already in a call');
    });

    test('should refuse when the callee is already in a call', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      const { caller: otherCaller } = await connect(OUTSIDER_ID);
      const { channelId } = await otherCaller.dms.open({ userId: CALLEE_ID });

      await expect(
        otherCaller.calls.start({ channelId, type: 'voice' })
      ).rejects.toThrow('User is already in a call');
    });

    test('should refuse when the caller is already in a voice channel', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      const runtime = new VoiceRuntime(VOICE_CHANNEL_ID);
      runtime.addUser(CALLER_ID, { micMuted: false, soundMuted: false });

      try {
        await expect(
          caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
        ).rejects.toThrow(
          'Leave your current voice channel before starting a call'
        );
      } finally {
        await runtime.destroy();
      }
    });
  });

  describe('accept and voice session', () => {
    test('should refuse joining before the call is accepted', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await expect(
        callee.voice.join({
          channelId: DM_CHANNEL_ID,
          state: { micMuted: false, soundMuted: false }
        })
      ).rejects.toThrow('No active call for this conversation');
    });

    test('should accept, let both join, and end the call when one leaves', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      const callerAccepted = collect(CALLER_ID, ServerEvents.CALL_ACCEPTED);
      const calleeAccepted = collect(CALLEE_ID, ServerEvents.CALL_ACCEPTED);
      const callerEnded = collect(CALLER_ID, ServerEvents.CALL_ENDED);
      const calleeLeft = collect(CALLEE_ID, ServerEvents.USER_LEAVE_VOICE);

      try {
        await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

        const accepted = await callee.calls.accept({
          channelId: DM_CHANNEL_ID
        });

        expect(accepted).toEqual(
          expect.objectContaining({
            channelId: DM_CHANNEL_ID,
            callerId: CALLER_ID,
            calleeId: CALLEE_ID
          })
        );

        const acceptedPayload = {
          channelId: DM_CHANNEL_ID,
          userId: CALLEE_ID,
          type: 'voice'
        };

        expect(callerAccepted.received).toEqual([acceptedPayload]);
        expect(calleeAccepted.received).toEqual([acceptedPayload]);

        await caller.voice.join({
          channelId: DM_CHANNEL_ID,
          state: { micMuted: false, soundMuted: false }
        });
        await callee.voice.join({
          channelId: DM_CHANNEL_ID,
          state: { micMuted: false, soundMuted: false }
        });

        const runtime = VoiceRuntime.findById(DM_CHANNEL_ID);
        expect(runtime?.getUser(CALLER_ID)).toBeDefined();
        expect(runtime?.getUser(CALLEE_ID)).toBeDefined();

        await callee.voice.leave();

        expect(VoiceRuntime.findById(DM_CHANNEL_ID)).toBeUndefined();
        expect(callerEnded.received).toEqual([
          { channelId: DM_CHANNEL_ID, reason: 'ended' }
        ]);
        expect(calleeLeft.received).toEqual([
          { channelId: DM_CHANNEL_ID, userId: CALLEE_ID },
          { channelId: DM_CHANNEL_ID, userId: CALLER_ID }
        ]);
      } finally {
        callerAccepted.stop();
        calleeAccepted.stop();
        callerEnded.stop();
        calleeLeft.stop();
        const runtime = VoiceRuntime.findById(DM_CHANNEL_ID);
        if (runtime) await runtime.destroy();
      }
    });

    test('should refuse a non participant joining an active call', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);
      const { caller: outsider } = await connect(OUTSIDER_ID);

      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });
      await callee.calls.accept({ channelId: DM_CHANNEL_ID });

      try {
        await expect(
          outsider.voice.join({
            channelId: DM_CHANNEL_ID,
            state: { micMuted: false, soundMuted: false }
          })
        ).rejects.toThrow('Insufficient channel permissions');
      } finally {
        const runtime = VoiceRuntime.findById(DM_CHANNEL_ID);
        if (runtime) await runtime.destroy();
      }
    });

    test('should refuse accepting a call that is not ringing for the user', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await expect(
        caller.calls.accept({ channelId: DM_CHANNEL_ID })
      ).rejects.toThrow('Call is no longer ringing');

      await expect(
        caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' })
      ).rejects.toThrow('You are already in a call');

      // caller keeps the call ringing even though they tried to accept it
      await expect(
        callee.calls.accept({ channelId: DM_CHANNEL_ID })
      ).resolves.toEqual(
        expect.objectContaining({ callerId: CALLER_ID, calleeId: CALLEE_ID })
      );

      try {
        // cleanup runtime if the test left any
        const runtime = VoiceRuntime.findById(DM_CHANNEL_ID);
        if (runtime) await runtime.destroy();
      } catch {
        // ignore
      }
    });
  });

  describe('decline, cancel and timeout', () => {
    test('should decline and tell both participants', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      const callerDeclined = collect(CALLER_ID, ServerEvents.CALL_DECLINED);
      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await callee.calls.decline({ channelId: DM_CHANNEL_ID });

      expect(callerDeclined.received).toEqual([
        { channelId: DM_CHANNEL_ID, userId: CALLEE_ID }
      ]);
      expect(getCallForUser(CALLER_ID)).toBeUndefined();

      callerDeclined.stop();
    });

    test('should refuse declining when not the callee', async () => {
      const { caller } = await connect(CALLER_ID);
      await connect(CALLEE_ID);

      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await expect(
        caller.calls.decline({ channelId: DM_CHANNEL_ID })
      ).rejects.toThrow('Call is no longer ringing');
    });

    test('should cancel a ringing call for the caller only', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      const calleeCancelled = collect(CALLEE_ID, ServerEvents.CALL_CANCELLED);
      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await expect(
        callee.calls.cancel({ channelId: DM_CHANNEL_ID })
      ).rejects.toThrow('Call is no longer ringing');

      await caller.calls.cancel({ channelId: DM_CHANNEL_ID });

      expect(calleeCancelled.received).toEqual([
        {
          channelId: DM_CHANNEL_ID,
          userId: CALLER_ID,
          reason: 'cancelled'
        }
      ]);

      await expect(
        callee.calls.accept({ channelId: DM_CHANNEL_ID })
      ).rejects.toThrow('Call is no longer ringing');

      calleeCancelled.stop();
    });

    test('should expire a ringing call after timeout', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      const callerCancelled = collect(CALLER_ID, ServerEvents.CALL_CANCELLED);
      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      expireRingingCall(DM_CHANNEL_ID);

      expect(callerCancelled.received).toEqual([
        {
          channelId: DM_CHANNEL_ID,
          userId: CALLER_ID,
          reason: 'timeout'
        }
      ]);
      expect(getCallForUser(CALLER_ID)).toBeUndefined();

      await expect(
        callee.calls.accept({ channelId: DM_CHANNEL_ID })
      ).rejects.toThrow('Call is no longer ringing');

      callerCancelled.stop();
    });

    test('should cancel a pending call when the user disconnects', async () => {
      const { caller } = await connect(CALLER_ID);
      const { socket: calleeSocket } = await connect(CALLEE_ID);

      const callerCancelled = collect(CALLER_ID, ServerEvents.CALL_CANCELLED);
      await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'voice' });

      await handleSocketClose(calleeSocket);

      expect(callerCancelled.received).toEqual([
        {
          channelId: DM_CHANNEL_ID,
          userId: CALLEE_ID,
          reason: 'disconnected'
        }
      ]);
      expect(getCallForUser(CALLER_ID)).toBeUndefined();

      callerCancelled.stop();
    });
  });

  describe('end', () => {
    test('should end an active call and remove both users from voice', async () => {
      const { caller } = await connect(CALLER_ID);
      const { caller: callee } = await connect(CALLEE_ID);

      const callerEnded = collect(CALLER_ID, ServerEvents.CALL_ENDED);

      try {
        await caller.calls.start({ channelId: DM_CHANNEL_ID, type: 'video' });
        await callee.calls.accept({ channelId: DM_CHANNEL_ID });

        await caller.voice.join({
          channelId: DM_CHANNEL_ID,
          state: { micMuted: false, soundMuted: false }
        });
        await callee.voice.join({
          channelId: DM_CHANNEL_ID,
          state: { micMuted: false, soundMuted: false }
        });

        await caller.calls.end({ channelId: DM_CHANNEL_ID });

        expect(VoiceRuntime.findById(DM_CHANNEL_ID)).toBeUndefined();
        expect(callerEnded.received).toEqual([
          { channelId: DM_CHANNEL_ID, reason: 'ended' }
        ]);
        expect(getCallForUser(CALLER_ID)).toBeUndefined();

        await expect(
          caller.calls.end({ channelId: DM_CHANNEL_ID })
        ).rejects.toThrow('No active call for this conversation');
      } finally {
        callerEnded.stop();
        const runtime = VoiceRuntime.findById(DM_CHANNEL_ID);
        if (runtime) await runtime.destroy();
      }
    });
  });
});
