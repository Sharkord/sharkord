import type { TPluginTask } from '@sharkord/plugin-sdk';
import { getErrorMessage } from '@sharkord/shared';
import { CronJob } from 'cron';
import type { ScopedLogger } from './plugin-logger';

type TScheduledTask = {
  start: () => void;
  cancel: () => void;
};

const createSchedule = (task: TPluginTask, run: () => void) => {
  const { intervalMs, cron, timeZone } = task;

  if (intervalMs !== undefined) {
    if (cron !== undefined || timeZone !== undefined) {
      throw new Error('Interval tasks cannot specify cron or timeZone.');
    }

    if (
      !Number.isInteger(intervalMs) ||
      intervalMs < 1 ||
      intervalMs > 2_147_483_647
    ) {
      throw new Error(
        'Task intervalMs must be an integer between 1 and 2147483647.'
      );
    }

    let timer: ReturnType<typeof setInterval> | undefined;

    return {
      start: () => {
        timer = setInterval(run, intervalMs);
      },
      stop: () => clearInterval(timer)
    };
  }

  if (typeof cron !== 'string' || !cron.trim()) {
    throw new Error('A task needs an intervalMs or cron schedule.');
  }

  return CronJob.from({
    cronTime: cron,
    timeZone: timeZone ?? 'UTC',
    onTick: run
  });
};

class PluginTasks {
  private tasks = new Map<string, TScheduledTask>();
  private state: 'loading' | 'active' | 'unloaded' = 'loading';

  constructor(private readonly logger: ScopedLogger) {}

  public register = (task: TPluginTask) => {
    if (this.state === 'unloaded') {
      throw new Error('Cannot register tasks after plugin unload.');
    }

    const { name, executes, runOnStart } = task;

    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof executes !== 'function'
    ) {
      throw new Error('A task needs a name and an executes function.');
    }

    if (this.tasks.has(name)) {
      throw new Error(`Task '${name}' is already registered.`);
    }

    const controller = new AbortController();
    const { signal } = controller;

    let running = false;

    const run = async () => {
      if (running || signal.aborted) return;

      running = true;

      try {
        await executes(signal);
      } catch (error) {
        if (!signal.aborted) {
          this.logger.error(`Task '${name}' failed:`, getErrorMessage(error));
        }
      } finally {
        running = false;
      }
    };

    const schedule = createSchedule(task, run);

    const cancel = () => {
      if (signal.aborted) return;

      this.tasks.delete(name);
      schedule.stop();
      controller.abort();
    };

    const start = () => {
      schedule.start();

      if (runOnStart) {
        queueMicrotask(run);
      }
    };

    if (this.state === 'active') {
      start();
    }

    this.tasks.set(name, { start, cancel });

    return cancel;
  };

  public activate = () => {
    if (this.state !== 'loading') return;

    this.state = 'active';

    for (const task of this.tasks.values()) {
      task.start();
    }
  };

  public unload = () => {
    this.state = 'unloaded';

    for (const task of this.tasks.values()) {
      task.cancel();
    }
  };
}

export { PluginTasks };
