import { expect, test } from 'bun:test';
import { PluginApiRegistry } from '../api-registry';

const list = async () => [];
type TCounter = { next: () => number };

test('consumers without a contract can call available methods and skip missing ones', async () => {
  const registry = new PluginApiRegistry();
  const provider = registry.create('provider', list);
  const consumer = registry.create('consumer', list);

  provider.expose({ greet: async (name: string) => `Hello ${name}` });
  registry.activate('provider');

  const api = consumer.get('provider');

  expect(await api?.greet?.('World')).toBe('Hello World');
  expect(api?.missing?.()).toBeUndefined();
});

test('only publishes complete APIs and revokes captured methods on either side', () => {
  const registry = new PluginApiRegistry();

  const provider = registry.create('provider', list);
  const consumer = registry.create('consumer', list);

  let count = 0;

  const methods = { next: () => ++count };

  const withdraw = provider.expose(methods);

  expect(consumer.get('provider')).toBeUndefined();

  registry.activate('provider');

  const first = consumer.get<TCounter>('provider');

  expect(first?.next()).toBe(1);
  expect(() => provider.expose(methods)).toThrow('already exposed');

  withdraw();

  provider.expose(methods);

  withdraw();

  expect(() => first?.next()).toThrow('no longer available');

  const second = consumer.get<TCounter>('provider');

  expect(second?.next()).toBe(2);

  registry.unload('consumer');

  expect(() => second?.next()).toThrow('no longer active');
  expect(count).toBe(2);
});

test('rejects stale contexts and saved functions even after a provider reloads', () => {
  const registry = new PluginApiRegistry();

  const provider = registry.create('provider', list);
  const consumer = registry.create('consumer', list);

  provider.expose({ next: () => 1 });
  registry.activate('provider');

  const saved = consumer.get<TCounter>('provider');

  registry.unload('provider');

  const replacement = registry.create('provider', list);

  replacement.expose({ next: () => 2 });
  registry.activate('provider');

  expect(() => provider.expose({ next: () => 3 })).toThrow('no longer active');
  expect(() => saved?.next()).toThrow('no longer available');

  const fresh = consumer.get<TCounter>('provider');

  expect(fresh?.next()).toBe(2);
});

test('events are scoped to the sender and stop on unsubscribe or unload', async () => {
  const registry = new PluginApiRegistry();

  const provider = registry.create('provider', list);
  const other = registry.create('other', list);
  const consumer = registry.create('consumer', list);

  const received: number[] = [];

  const listen = (value: number) => {
    received.push(value);
  };

  const off = consumer.on('provider', 'tick', listen);

  registry.activate('consumer');
  registry.activate('other');

  await expect(provider.emit('tick', 0)).rejects.toThrow(
    'before the plugin has loaded'
  );

  registry.activate('provider');

  await other.emit('tick', 1);
  await provider.emit('tick', 2);

  off();

  await provider.emit('tick', 3);

  consumer.on('provider', 'tick', listen);
  registry.unload('consumer');

  await provider.emit('tick', 4);

  expect(received).toEqual([2]);
});

test('a failed load cannot publish methods or receive future events', async () => {
  const registry = new PluginApiRegistry();

  const provider = registry.create('provider', list);
  const failed = registry.create('failed', list);

  const calls: string[] = [];

  failed.expose({ next: () => 1 });
  failed.on('provider', 'tick', () => {
    calls.push('tick');
  });
  failed.onChange(() => {
    calls.push('change');
  });

  registry.unload('failed');
  registry.activate('provider');
  provider.expose({ next: () => 1 });

  await provider.emit('tick', 1);

  expect(calls).toEqual([]);
  expect(provider.get('failed')).toBeUndefined();
});
