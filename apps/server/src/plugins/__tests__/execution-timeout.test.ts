import { describe, expect, test } from 'bun:test';
import { withAbortableTimeout, withTimeout } from '../execution-timeout';

describe('execution-timeout', () => {
  describe('withTimeout', () => {
    test('should resolve with the task value when task completes before timeout', async () => {
      const result = await withTimeout(
        Promise.resolve('hello'),
        1000,
        'Timed out'
      );

      expect(result).toBe('hello');
    });

    test('should return the correct type', async () => {
      const result = await withTimeout(
        Promise.resolve({ id: 1, name: 'test' }),
        1000,
        'Timed out'
      );

      expect(result).toEqual({ id: 1, name: 'test' });
    });

    test('should throw with the timeout message when task exceeds timeout', async () => {
      const slowTask = new Promise<string>((resolve) => {
        setTimeout(() => resolve('done'), 200);
      });

      await expect(
        withTimeout(slowTask, 50, 'Custom timeout message')
      ).rejects.toThrow('Custom timeout message');
    });

    test('should forward the task rejection when task rejects before timeout', async () => {
      const failingTask = Promise.reject(new Error('Task failed'));

      await expect(withTimeout(failingTask, 1000, 'Timed out')).rejects.toThrow(
        'Task failed'
      );
    });

    test('should handle task that rejects with a non-error value', async () => {
      const failingTask = Promise.reject('string rejection');

      await expect(withTimeout(failingTask, 1000, 'Timed out')).rejects.toBe(
        'string rejection'
      );
    });

    test('should resolve immediately resolving promises', async () => {
      const result = await withTimeout(Promise.resolve(42), 50, 'Timed out');

      expect(result).toBe(42);
    });
  });

  describe('withAbortableTimeout', () => {
    const never = () => new Promise<never>(() => {});

    test('should abort the signal when the work runs past the timeout', async () => {
      let signal: AbortSignal | undefined;

      await expect(
        withAbortableTimeout(
          (received) => {
            signal = received;

            return never();
          },
          20,
          'Too slow'
        )
      ).rejects.toThrow('Too slow');

      expect(signal?.aborted).toBe(true);
      expect((signal?.reason as Error).message).toBe('Too slow');
    });

    test('should abort the signal when the lifetime ends first', async () => {
      const lifetime = new AbortController();
      let signal: AbortSignal | undefined;

      const run = withAbortableTimeout(
        (received) => {
          signal = received;

          return new Promise<string>((resolve) => {
            received.addEventListener('abort', () => resolve('stopped'));
          });
        },
        1000,
        'Too slow',
        lifetime.signal
      );

      await Bun.sleep(0);
      lifetime.abort(new Error('unloaded'));

      expect(await run).toBe('stopped');
      expect((signal?.reason as Error).message).toBe('unloaded');
    });

    test('should leave the signal alone when the work finishes in time', async () => {
      let signal: AbortSignal | undefined;

      const result = await withAbortableTimeout(
        (received) => {
          signal = received;

          return 'done';
        },
        1000,
        'Too slow'
      );

      expect(result).toBe('done');
      expect(signal?.aborted).toBe(false);
    });
  });
});
