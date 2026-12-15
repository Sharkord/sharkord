import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { PluginTasks } from '../plugin-tasks';

const error = mock(() => {});
let tasks: PluginTasks;

beforeEach(() => {
  error.mockClear();
  tasks = new PluginTasks({ log: () => {}, debug: () => {}, error });
});

afterEach(() => {
  tasks.unload();
});

test('failed loads discard pending tasks and reject late registrations', async () => {
  const executes = mock(() => {});
  const task = { name: 'sync', intervalMs: 1, runOnStart: true, executes };

  tasks.register(task);
  await Bun.sleep(10);
  expect(executes).not.toHaveBeenCalled();

  tasks.unload();
  tasks.activate();

  expect(() => tasks.register(task)).toThrow('after plugin unload');
  await Bun.sleep(10);
  expect(executes).not.toHaveBeenCalled();
});

test('skips overlapping ticks, recovers from failures and cancels in-flight work', async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<AbortSignal>();
  let calls = 0;

  const cancel = tasks.register({
    name: 'refresh',
    intervalMs: 5,
    runOnStart: true,
    executes: async (signal) => {
      calls++;

      if (calls === 1) {
        await first.promise;
        throw new Error('offline');
      }

      second.resolve(signal);

      await new Promise((resolve) => {
        signal.addEventListener('abort', resolve, { once: true });
      });
    }
  });

  tasks.activate();
  await Bun.sleep(25);
  expect(calls).toBe(1);

  first.resolve();

  const signal = await second.promise;

  expect(error).toHaveBeenCalledWith("Task 'refresh' failed:", 'offline');
  expect(signal.aborted).toBe(false);

  cancel();
  expect(signal.aborted).toBe(true);
  await Bun.sleep(20);
  expect(calls).toBe(2);
});

test('supports cron jobs added after load and aborts them on unload', async () => {
  const tick = Promise.withResolvers<AbortSignal>();

  tasks.activate();
  tasks.register({
    name: 'clock',
    cron: '* * * * * *',
    timeZone: 'Europe/Lisbon',
    executes: tick.resolve
  });

  const signal = await tick.promise;

  expect(signal.aborted).toBe(false);
  tasks.unload();
  expect(signal.aborted).toBe(true);
});

test('a stale cancellation cannot stop a replacement with the same name', async () => {
  tasks.activate();

  const original = mock(() => {});
  const replacement = mock(() => {});
  const task = { name: 'report', cron: '0 12 * * *', runOnStart: true };
  const cancel = tasks.register({ ...task, executes: original });

  expect(() => tasks.register({ ...task, executes: replacement })).toThrow(
    'already registered'
  );

  cancel();
  tasks.register({ ...task, executes: replacement });
  cancel();
  await Promise.resolve();

  expect(original).not.toHaveBeenCalled();
  expect(replacement).toHaveBeenCalledTimes(1);
});

test('rejects invalid schedules before starting timers', () => {
  const task = { name: 'report', executes: () => {} };

  for (const intervalMs of [0, -1, 0.5, 2_147_483_648, NaN]) {
    expect(() => tasks.register({ ...task, intervalMs })).toThrow('intervalMs');
  }

  expect(() => tasks.register({ ...task, cron: 'invalid' })).toThrow();
  expect(() =>
    tasks.register({ ...task, cron: '* * * * *', timeZone: 'invalid' })
  ).toThrow();
  expect(() => tasks.register({ ...task, name: ' ', intervalMs: 100 })).toThrow(
    'name'
  );
});
