import { VoiceRuntime } from '../runtimes/voice';

const pendingInitializations = new Map<number, Promise<VoiceRuntime>>();

// dm runtimes are created the first time someone joins the call. two participants can
// join at the same time, so the second one has to wait for the first init to finish
const ensureDmVoiceRuntime = async (
  channelId: number
): Promise<VoiceRuntime> => {
  const pending = pendingInitializations.get(channelId);

  if (pending) return pending;

  const existing = VoiceRuntime.findById(channelId);

  if (existing) return existing;

  const initialization = (async () => {
    const runtime = new VoiceRuntime(channelId);

    try {
      await runtime.init();
    } catch (error) {
      await runtime.destroy().catch(() => {});
      throw error;
    }

    return runtime;
  })().finally(() => {
    pendingInitializations.delete(channelId);
  });

  pendingInitializations.set(channelId, initialization);

  return initialization;
};

export { ensureDmVoiceRuntime };
