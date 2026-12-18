const COMMAND_EXECUTION_TIMEOUT_MS = 30_000;
const ACTION_EXECUTION_TIMEOUT_MS = 30_000;
const EVENT_HANDLER_TIMEOUT_MS = 10_000;
const HOOK_EXECUTION_TIMEOUT_MS = 30_000;
const LIFECYCLE_TIMEOUT_MS = 30_000;

class PluginTimeoutError extends Error {}

const withTimeout = async <T>(
  task: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  onTimeout?: () => void
): Promise<T> => {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      onTimeout?.();
      reject(new PluginTimeoutError(timeoutMessage));
    }, timeoutMs);
  });

  try {
    return await Promise.race([task, timeoutPromise]);
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  }
};

const withAbortableTimeout = <T>(
  run: (signal: AbortSignal) => T | Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  lifetime?: AbortSignal
): Promise<T> => {
  const controller = new AbortController();
  const signal = lifetime
    ? AbortSignal.any([lifetime, controller.signal])
    : controller.signal;

  return withTimeout(
    Promise.resolve().then(() => run(signal)),
    timeoutMs,
    timeoutMessage,
    () => controller.abort(new Error(timeoutMessage))
  );
};

export {
  ACTION_EXECUTION_TIMEOUT_MS,
  COMMAND_EXECUTION_TIMEOUT_MS,
  EVENT_HANDLER_TIMEOUT_MS,
  HOOK_EXECUTION_TIMEOUT_MS,
  LIFECYCLE_TIMEOUT_MS,
  PluginTimeoutError,
  withAbortableTimeout,
  withTimeout
};
