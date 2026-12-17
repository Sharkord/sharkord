import type { TInvokerContext } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { PluginLogger } from '../plugin-logger';
import { PluginStateStore } from '../plugin-state-store';
import { PluginRegistry, type TExecutableDefinition } from '../registry';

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
        executes: async (_ctx: TInvokerContext) => undefined
      })
    ).toThrow("action 'broken' must define validate() as a function.");
  });
});
