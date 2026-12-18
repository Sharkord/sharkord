import { DEFAULT_LOCALE, type TInvokerContext } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { PluginLogger } from '../plugin-logger';
import { PluginStateStore } from '../plugin-state-store';
import { PluginRegistry, type TExecutableDefinition } from '../registry';

const TIMEOUT_MS = 50;

const invokerCtx: TInvokerContext = {
  userId: 1,
  source: 'api',
  locale: DEFAULT_LOCALE
};

const createRegistry = async () => {
  const logger = new PluginLogger();
  const stateStore = new PluginStateStore();

  await stateStore.setEnabled('plugin-a', true);

  const registry = new PluginRegistry<TExecutableDefinition>(
    'action',
    TIMEOUT_MS,
    logger,
    stateStore
  );

  const logged = () => logger.getLogs('plugin-a').map(({ message }) => message);

  return { registry, logged };
};

const never = () => new Promise<never>(() => {});

describe('PluginRegistry', () => {
  test('should refuse a validate that is not a function', () => {
    const registry = new PluginRegistry<TExecutableDefinition>(
      'action',
      1000,
      new PluginLogger(),
      new PluginStateStore()
    );

    expect(() =>
      registry.register('plugin-a', {
        name: 'broken',
        validate: 'not a function' as unknown as () => unknown,
        executes: async () => undefined
      })
    ).toThrow("action 'broken' must define validate() as a function.");
  });

  test('should time out a validate that never settles', async () => {
    const { registry, logged } = await createRegistry();
    let executed = false;

    registry.register('plugin-a', {
      name: 'stuck',
      validate: never,
      executes: async () => {
        executed = true;
      }
    });

    await expect(
      registry.execute('plugin-a', 'stuck', invokerCtx, {})
    ).rejects.toThrow('The action received invalid input.');

    expect(executed).toBe(false);
    expect(logged().some((line) => line.includes('exceeded timeout'))).toBe(
      true
    );
  });

  test('should abort the signal of an execution that times out', async () => {
    const { registry, logged } = await createRegistry();
    let signal: AbortSignal | undefined;

    registry.register('plugin-a', {
      name: 'slow',
      executes: async (ctx) => {
        signal = ctx.signal;

        return never();
      }
    });

    await expect(
      registry.execute('plugin-a', 'slow', invokerCtx, {})
    ).rejects.toThrow('The action took too long to respond.');

    expect(signal?.aborted).toBe(true);
    expect(logged().some((line) => line.includes('exceeded timeout'))).toBe(
      true
    );
  });

  test('should abort a running execution when its plugin unloads', async () => {
    const logger = new PluginLogger();
    const stateStore = new PluginStateStore();
    const lifetime = new AbortController();

    await stateStore.setEnabled('plugin-a', true);

    const registry = new PluginRegistry<TExecutableDefinition>(
      'action',
      1000,
      logger,
      stateStore,
      () => lifetime.signal
    );

    registry.register('plugin-a', {
      name: 'waits',
      executes: async ({ signal }) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => resolve('stopped'));
        })
    });

    const running = registry.execute('plugin-a', 'waits', invokerCtx, {});

    await Bun.sleep(0);
    lifetime.abort();

    expect(await running).toBe('stopped');
  });

  test('should leave the signal alone when the execution finishes in time', async () => {
    const { registry } = await createRegistry();
    let signal: AbortSignal | undefined;

    registry.register('plugin-a', {
      name: 'quick',
      executes: async (ctx) => {
        signal = ctx.signal;

        return 'done';
      }
    });

    expect(await registry.execute('plugin-a', 'quick', invokerCtx, {})).toBe(
      'done'
    );
    expect(signal?.aborted).toBe(false);
  });

  test('should keep the validation reason out of the log when the payload is private', async () => {
    const { registry, logged } = await createRegistry();

    registry.register('plugin-a', {
      name: 'private',
      logPayload: false,
      validate: () => {
        throw new Error('expected a number, received hunter2');
      },
      executes: async () => undefined
    });

    await expect(
      registry.execute('plugin-a', 'private', invokerCtx, {})
    ).rejects.toThrow('The action received invalid input.');

    expect(logged()).toContain("Invalid input for action 'private'");
    expect(logged().some((line) => line.includes('hunter2'))).toBe(false);
  });

  test('should log the validation reason when the payload may be logged', async () => {
    const { registry, logged } = await createRegistry();

    registry.register('plugin-a', {
      name: 'public',
      validate: () => {
        throw new Error('expected a number');
      },
      executes: async () => undefined
    });

    await expect(
      registry.execute('plugin-a', 'public', invokerCtx, {})
    ).rejects.toThrow('The action received invalid input.');

    expect(logged()).toContain(
      "Invalid input for action 'public': expected a number"
    );
  });
});
