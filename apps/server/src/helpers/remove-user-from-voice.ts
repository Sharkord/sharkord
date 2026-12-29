import { ServerEvents } from '@sharkord/shared';
import {
  publishVoicePresence,
  unpublishHiddenChannelFromUser
} from '../db/publishers';
import { isDirectMessageChannel } from '../db/queries/dms';
import { VoiceRuntime } from '../runtimes/voice';
import { endActiveCall } from './calls';

const detachUser = async (runtime: VoiceRuntime, userId: number) => {
  runtime.removeUser(userId);

  await publishVoicePresence(runtime, ServerEvents.USER_LEAVE_VOICE, {
    channelId: runtime.id,
    userId
  });

  await unpublishHiddenChannelFromUser(userId, runtime.id);
};

const removeUserFromVoice = async (runtime: VoiceRuntime, userId: number) => {
  await detachUser(runtime, userId);

  if (!(await isDirectMessageChannel(runtime.id))) return;

  // a dm call only exists between the two participants: when one leaves, the call is over
  const remainingUserIds = runtime.getState().users.map(({ userId }) => userId);

  for (const otherUserId of remainingUserIds) {
    await detachUser(runtime, otherUserId);
  }

  endActiveCall(runtime.id, 'ended');

  if (VoiceRuntime.findById(runtime.id) === runtime) {
    await runtime.destroy();
  }
};

const endDmCallSession = async (channelId: number) => {
  const runtime = VoiceRuntime.findById(channelId);

  if (runtime) {
    const userIds = runtime.getState().users.map(({ userId }) => userId);

    for (const userId of userIds) {
      await detachUser(runtime, userId);
    }

    await runtime.destroy();
  }

  endActiveCall(channelId, 'ended');
};

export { endDmCallSession, removeUserFromVoice };
