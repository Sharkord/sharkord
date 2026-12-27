import type {
  THotkeyBinding,
  THotkeyCapabilities,
  THotkeySource,
  THotkeySourceEvent,
  THotkeyStatus
} from './types';

const NO_CAPABILITIES: THotkeyCapabilities = {
  keyUp: false,
  systemManaged: false
};

type TSourceState = {
  status: THotkeyStatus;
  capabilities: THotkeyCapabilities;
};

type TCreateCompositeSourceParams = {
  primary: THotkeySource;
  fallback: THotkeySource;
  canServePrimary: (combo: string) => boolean;
};

type TSide = 'primary' | 'fallback';

// two sources behind one dispatcher attach: the primary serves the combos it
// can register itself, the fallback serves the rest. capabilities and held
// keys stay per side here, because the merged view the dispatcher sees cannot
// express them: a side without key releases gets a synthesized up right after
// every down, and a side that disconnects gets synthesized ups for whatever
// it still holds, so the other side reporting keyUp cannot poison its binds
const createCompositeSource = ({
  primary,
  fallback,
  canServePrimary
}: TCreateCompositeSourceParams): THotkeySource => {
  const listeners = new Set<(event: THotkeySourceEvent) => void>();

  let primaryState: TSourceState = {
    status: 'disconnected',
    capabilities: NO_CAPABILITIES
  };
  let fallbackState: TSourceState = {
    status: 'disconnected',
    capabilities: NO_CAPABILITIES
  };
  let lastEmitted: TSourceState | undefined;
  let latestBindings: THotkeyBinding[] = [];
  let unsubscribePrimary: (() => void) | undefined;
  let unsubscribeFallback: (() => void) | undefined;

  const heldBySide: Record<TSide, Set<string>> = {
    primary: new Set(),
    fallback: new Set()
  };

  const emit = (event: THotkeySourceEvent) => {
    listeners.forEach((listener) => listener(event));
  };

  const mergedStatus = (): THotkeyStatus => {
    const statuses = [primaryState.status, fallbackState.status];

    if (statuses.includes('connected')) {
      return 'connected';
    }

    if (statuses.includes('connecting')) {
      return 'connecting';
    }

    if (statuses.includes('disconnected')) {
      return 'disconnected';
    }

    return 'failed';
  };

  const emitMergedStatus = () => {
    const merged: TSourceState = {
      status: mergedStatus(),
      capabilities: {
        keyUp:
          primaryState.capabilities.keyUp || fallbackState.capabilities.keyUp,
        systemManaged:
          primaryState.capabilities.systemManaged ||
          fallbackState.capabilities.systemManaged
      }
    };

    if (
      lastEmitted?.status === merged.status &&
      lastEmitted.capabilities.keyUp === merged.capabilities.keyUp &&
      lastEmitted.capabilities.systemManaged ===
        merged.capabilities.systemManaged
    ) {
      return;
    }

    lastEmitted = merged;
    emit({ type: 'status', ...merged });
  };

  const primaryBindings = () =>
    latestBindings.filter((bind) => canServePrimary(bind.combo));

  const fallbackBindings = () =>
    latestBindings.filter((bind) => !canServePrimary(bind.combo));

  const releaseHeld = (side: TSide) => {
    heldBySide[side].forEach((actionId) => {
      emit({ type: 'hotkey', actionId, phase: 'up' });
    });
    heldBySide[side].clear();
  };

  const resendSideBindings = (side: TSide) => {
    if (side === 'primary') {
      primary.setBindings(primaryBindings());

      return;
    }

    fallback.setBindings(fallbackBindings());
  };

  const handleEvent = (side: TSide) => (event: THotkeySourceEvent) => {
    if (event.type === 'status') {
      const previousStatus =
        side === 'primary' ? primaryState.status : fallbackState.status;
      const state = {
        status: event.status,
        capabilities: event.capabilities
      };

      if (side === 'primary') {
        primaryState = state;
      } else {
        fallbackState = state;
      }

      // a side that just connected may hold bindings the merged status
      // never re-announced, so resend its share right away
      if (event.status === 'connected' && previousStatus !== 'connected') {
        resendSideBindings(side);
      }

      if (event.status !== 'connected' && previousStatus === 'connected') {
        releaseHeld(side);
      }

      emitMergedStatus();

      return;
    }

    if (event.type === 'hotkey') {
      const capabilities =
        side === 'primary'
          ? primaryState.capabilities
          : fallbackState.capabilities;

      if (event.phase === 'down') {
        heldBySide[side].add(event.actionId);
        emit(event);

        if (!capabilities.keyUp) {
          heldBySide[side].delete(event.actionId);
          emit({ type: 'hotkey', actionId: event.actionId, phase: 'up' });
        }

        return;
      }

      heldBySide[side].delete(event.actionId);
    }

    emit(event);
  };

  const releaseFallback = () => {
    if (!unsubscribeFallback) {
      return;
    }

    releaseHeld('fallback');
    unsubscribeFallback();
    unsubscribeFallback = undefined;
    fallbackState = {
      status: 'disconnected',
      capabilities: NO_CAPABILITIES
    };
    emitMergedStatus();
  };

  const ensureFallbackSubscription = () => {
    if (listeners.size === 0 || unsubscribeFallback) {
      return;
    }

    unsubscribeFallback = fallback.subscribe(handleEvent('fallback'));
  };

  const setBindings = (bindings: THotkeyBinding[]) => {
    latestBindings = bindings;

    primary.setBindings(primaryBindings());
    fallback.setBindings(fallbackBindings());

    // without fallback binds there is nothing for the fallback to do, and
    // subscribing to it would only spawn a connection nobody needs
    if (fallbackBindings().length > 0) {
      ensureFallbackSubscription();

      return;
    }

    releaseFallback();
  };

  const reconnect = () => {
    primary.reconnect();

    if (unsubscribeFallback) {
      fallback.reconnect();
    }
  };

  const subscribe = (listener: (event: THotkeySourceEvent) => void) => {
    listeners.add(listener);

    if (listeners.size === 1) {
      unsubscribePrimary = primary.subscribe(handleEvent('primary'));

      if (fallbackBindings().length > 0) {
        ensureFallbackSubscription();
      }
    }

    return () => {
      listeners.delete(listener);

      if (listeners.size > 0) {
        return;
      }

      if (unsubscribePrimary) {
        unsubscribePrimary();
        unsubscribePrimary = undefined;
      }

      releaseFallback();
    };
  };

  return { reconnect, setBindings, subscribe };
};

export { createCompositeSource };
