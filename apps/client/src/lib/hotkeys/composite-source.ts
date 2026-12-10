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

// two sources behind one dispatcher attach: the primary serves the combos it
// can register itself, the fallback serves the rest, and the dispatcher sees
// one merged status (connected when either side is) with merged capabilities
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
  let unsubscribePrimary: (() => void) | undefined;
  let unsubscribeFallback: (() => void) | undefined;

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

  const handleEvent =
    (side: 'primary' | 'fallback') => (event: THotkeySourceEvent) => {
      if (event.type === 'status') {
        const state = {
          status: event.status,
          capabilities: event.capabilities
        };

        if (side === 'primary') {
          primaryState = state;
        } else {
          fallbackState = state;
        }

        emitMergedStatus();

        return;
      }

      emit(event);
    };

  const setBindings = (bindings: THotkeyBinding[]) => {
    primary.setBindings(bindings.filter((bind) => canServePrimary(bind.combo)));
    fallback.setBindings(
      bindings.filter((bind) => !canServePrimary(bind.combo))
    );
  };

  const reconnect = () => {
    primary.reconnect();
    fallback.reconnect();
  };

  const subscribe = (listener: (event: THotkeySourceEvent) => void) => {
    listeners.add(listener);

    if (listeners.size === 1) {
      unsubscribePrimary = primary.subscribe(handleEvent('primary'));
      unsubscribeFallback = fallback.subscribe(handleEvent('fallback'));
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

      if (unsubscribeFallback) {
        unsubscribeFallback();
        unsubscribeFallback = undefined;
      }
    };
  };

  return { reconnect, setBindings, subscribe };
};

export { createCompositeSource };
