import { createCompositeSource } from '@/lib/hotkeys/composite-source';
import type {
  THotkeyBinding,
  THotkeyCapabilities,
  THotkeySource,
  THotkeySourceEvent
} from '@/lib/hotkeys/types';
import { describe, expect, it } from 'bun:test';

const NO_CAPABILITIES: THotkeyCapabilities = {
  keyUp: false,
  systemManaged: false
};

type TFakeSource = THotkeySource & {
  bindings: THotkeyBinding[];
  emit: (event: THotkeySourceEvent) => void;
  unsubscribed: () => boolean;
  reconnects: () => number;
};

const createFakeSource = (): TFakeSource => {
  const listeners = new Set<(event: THotkeySourceEvent) => void>();

  let bindings: THotkeyBinding[] = [];
  let unsubscribed = false;
  let reconnectCount = 0;

  return {
    get bindings() {
      return bindings;
    },
    emit: (event) => {
      listeners.forEach((listener) => listener(event));
    },
    unsubscribed: () => unsubscribed,
    reconnects: () => reconnectCount,
    reconnect: () => {
      reconnectCount += 1;
    },
    setBindings: (next) => {
      bindings = next;
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        unsubscribed = true;
        listeners.delete(listener);
      };
    }
  };
};

const statusEvent = (
  status: THotkeySourceEvent & { type: 'status' }
): THotkeySourceEvent => status;

describe('composite hotkey source', () => {
  it('routes bindings by whether the primary can serve the combo', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });

    source.setBindings([
      { actionId: 'mute', combo: 'ctrl+KeyM' },
      { actionId: 'deafen', combo: 'Unknown168' }
    ]);

    expect(primary.bindings).toEqual([
      { actionId: 'mute', combo: 'ctrl+KeyM' }
    ]);
    expect(fallback.bindings).toEqual([
      { actionId: 'deafen', combo: 'Unknown168' }
    ]);
  });

  it('forwards hotkey events from both sides', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: () => true
    });
    const events: THotkeySourceEvent[] = [];

    const unsubscribe = source.subscribe((event) => events.push(event));

    primary.emit({ type: 'hotkey', actionId: 'mute', phase: 'down' });
    fallback.emit({ type: 'hotkey', actionId: 'deafen', phase: 'down' });

    expect(events).toEqual([
      { type: 'hotkey', actionId: 'mute', phase: 'down' },
      { type: 'hotkey', actionId: 'deafen', phase: 'down' }
    ]);

    unsubscribe();
  });

  it('reports one merged status and capabilities', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: () => true
    });
    const events: THotkeySourceEvent[] = [];

    const unsubscribe = source.subscribe((event) => events.push(event));

    fallback.emit(
      statusEvent({
        type: 'status',
        status: 'failed',
        capabilities: NO_CAPABILITIES
      })
    );
    primary.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );

    expect(events).toEqual([
      {
        type: 'status',
        status: 'disconnected',
        capabilities: NO_CAPABILITIES
      },
      {
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      }
    ]);

    unsubscribe();
  });

  it('reconnects both sides and unsubscribes both', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: () => true
    });

    const unsubscribe = source.subscribe(() => {});

    source.reconnect();

    expect(primary.reconnects()).toBe(1);
    expect(fallback.reconnects()).toBe(1);

    unsubscribe();

    expect(primary.unsubscribed()).toBe(true);
    expect(fallback.unsubscribed()).toBe(true);
  });
});
