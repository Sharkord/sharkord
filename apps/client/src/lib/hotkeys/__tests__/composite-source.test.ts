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
  calls: THotkeyBinding[][];
  emit: (event: THotkeySourceEvent) => void;
  unsubscribed: () => boolean;
  reconnects: () => number;
  subscribed: () => boolean;
};

const createFakeSource = (): TFakeSource => {
  const listeners = new Set<(event: THotkeySourceEvent) => void>();

  let bindings: THotkeyBinding[] = [];
  const calls: THotkeyBinding[][] = [];
  let unsubscribed = false;
  let reconnectCount = 0;

  return {
    get bindings() {
      return bindings;
    },
    calls,
    emit: (event) => {
      listeners.forEach((listener) => listener(event));
    },
    unsubscribed: () => unsubscribed,
    reconnects: () => reconnectCount,
    subscribed: () => listeners.size > 0,
    reconnect: () => {
      reconnectCount += 1;
    },
    setBindings: (next) => {
      bindings = next;
      calls.push([...next]);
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
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });
    const events: THotkeySourceEvent[] = [];

    const unsubscribe = source.subscribe((event) => events.push(event));

    source.setBindings([
      { actionId: 'mute', combo: 'ctrl+KeyM' },
      { actionId: 'deafen', combo: 'Unknown168' }
    ]);
    primary.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );
    fallback.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );
    events.length = 0;

    primary.emit({ type: 'hotkey', actionId: 'mute', phase: 'down' });
    fallback.emit({ type: 'hotkey', actionId: 'deafen', phase: 'down' });

    expect(events).toEqual([
      { type: 'hotkey', actionId: 'mute', phase: 'down' },
      { type: 'hotkey', actionId: 'deafen', phase: 'down' }
    ]);

    unsubscribe();
  });

  it('synthesizes an up for a side that never sends key releases', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: () => true
    });
    const events: THotkeySourceEvent[] = [];

    const unsubscribe = source.subscribe((event) => events.push(event));

    primary.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: NO_CAPABILITIES
      })
    );
    fallback.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );
    events.length = 0;

    primary.emit({ type: 'hotkey', actionId: 'mute', phase: 'down' });
    primary.emit({ type: 'hotkey', actionId: 'mute', phase: 'down' });

    expect(events).toEqual([
      { type: 'hotkey', actionId: 'mute', phase: 'down' },
      { type: 'hotkey', actionId: 'mute', phase: 'up' },
      { type: 'hotkey', actionId: 'mute', phase: 'down' },
      { type: 'hotkey', actionId: 'mute', phase: 'up' }
    ]);

    unsubscribe();
  });

  it('synthesizes an up for a held fallback key when the fallback drops', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });
    const events: THotkeySourceEvent[] = [];

    const unsubscribe = source.subscribe((event) => events.push(event));

    source.setBindings([{ actionId: 'ptt', combo: 'Unknown168' }]);
    primary.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );
    fallback.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );
    events.length = 0;

    fallback.emit({ type: 'hotkey', actionId: 'ptt', phase: 'down' });
    fallback.emit(
      statusEvent({
        type: 'status',
        status: 'disconnected',
        capabilities: NO_CAPABILITIES
      })
    );

    expect(events).toEqual([
      { type: 'hotkey', actionId: 'ptt', phase: 'down' },
      { type: 'hotkey', actionId: 'ptt', phase: 'up' }
    ]);

    unsubscribe();
  });

  it('resends fallback bindings when the fallback connects late', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });

    const unsubscribe = source.subscribe(() => {});

    source.setBindings([
      { actionId: 'mute', combo: 'ctrl+KeyM' },
      { actionId: 'deafen', combo: 'Unknown168' }
    ]);
    const callsBeforeConnect = fallback.calls.length;

    primary.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );
    fallback.emit(
      statusEvent({
        type: 'status',
        status: 'connected',
        capabilities: { keyUp: true, systemManaged: false }
      })
    );

    expect(fallback.calls.length).toBeGreaterThan(callsBeforeConnect);
    expect(fallback.calls[fallback.calls.length - 1]).toEqual([
      { actionId: 'deafen', combo: 'Unknown168' }
    ]);

    unsubscribe();
  });

  it('does not subscribe the fallback until it has bindings', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });

    const unsubscribe = source.subscribe(() => {});

    expect(fallback.subscribed()).toBe(false);

    source.setBindings([{ actionId: 'mute', combo: 'ctrl+KeyM' }]);

    expect(fallback.subscribed()).toBe(false);

    source.setBindings([{ actionId: 'deafen', combo: 'Unknown168' }]);

    expect(fallback.subscribed()).toBe(true);

    unsubscribe();
  });

  it('reports one merged status and capabilities', () => {
    const primary = createFakeSource();
    const fallback = createFakeSource();
    const source = createCompositeSource({
      primary,
      fallback,
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });
    const events: THotkeySourceEvent[] = [];

    const unsubscribe = source.subscribe((event) => events.push(event));

    source.setBindings([{ actionId: 'deafen', combo: 'Unknown168' }]);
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
      canServePrimary: (combo) => !combo.startsWith('Unknown')
    });

    const unsubscribe = source.subscribe(() => {});

    source.setBindings([{ actionId: 'deafen', combo: 'Unknown168' }]);
    source.reconnect();

    expect(primary.reconnects()).toBe(1);
    expect(fallback.reconnects()).toBe(1);

    unsubscribe();

    expect(primary.unsubscribed()).toBe(true);
    expect(fallback.unsubscribed()).toBe(true);
  });
});
