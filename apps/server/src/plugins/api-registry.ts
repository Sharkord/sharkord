import type { TPluginApi, TPluginApiChange } from '@sharkord/plugin-sdk';
import { EventBus } from './event-bus';

type TApiEvents = {
  change: TPluginApiChange;
  [event: `event:${string}`]: unknown;
};

type TMethods = Map<string, (...args: unknown[]) => unknown>;

type TSession = {
  loaded: boolean;
  methods?: TMethods;
};

const eventKey = (pluginId: string, event: string): `event:${string}` =>
  `event:${JSON.stringify([pluginId, event])}`;

class PluginApiRegistry {
  private sessions = new Map<string, TSession>();
  private events = new EventBus<TApiEvents>();

  public available = (pluginId: string) => {
    const session = this.sessions.get(pluginId);

    return !!session?.loaded && !!session.methods;
  };

  private notify = (pluginId: string, available: boolean) => {
    this.events.emit('change', { pluginId, available });
  };

  public activate = (pluginId: string) => {
    const session = this.sessions.get(pluginId);

    if (!session || session.loaded) return;

    session.loaded = true;

    if (session.methods) {
      this.notify(pluginId, true);
    }
  };

  public unload = (pluginId: string) => {
    const available = this.available(pluginId);

    this.sessions.delete(pluginId);
    this.events.unload(pluginId);

    if (available) {
      this.notify(pluginId, false);
    }
  };

  public create = (pluginId: string, list: TPluginApi['list']): TPluginApi => {
    this.unload(pluginId);

    const session: TSession = { loaded: false };

    this.sessions.set(pluginId, session);

    const current = () => this.sessions.get(pluginId) === session;

    const assertCurrent = () => {
      if (!current()) {
        throw new Error(`Plugin '${pluginId}' is no longer active.`);
      }
    };

    return {
      list: () => {
        assertCurrent();

        return list();
      },
      expose: (api) => {
        assertCurrent();

        if (session.methods) {
          throw new Error('An API is already exposed.');
        }

        const methods: TMethods = new Map();

        for (const [name, method] of Object.entries(api)) {
          if (!name.trim() || typeof method !== 'function') {
            throw new Error('Plugin APIs must contain only named functions.');
          }

          methods.set(name, method.bind(api));
        }

        if (!methods.size) {
          throw new Error('A plugin API needs at least one method.');
        }

        session.methods = methods;

        if (session.loaded) {
          this.notify(pluginId, true);
        }

        return () => {
          if (!current() || session.methods !== methods) return;

          session.methods = undefined;

          if (session.loaded) {
            this.notify(pluginId, false);
          }
        };
      },
      get: <T>(target: string) => {
        assertCurrent();

        const provider = this.sessions.get(target);
        const methods = provider?.methods;

        if (!provider?.loaded || !methods) return;

        const api: Record<string, (...args: unknown[]) => unknown> =
          Object.create(null);

        for (const [name, method] of methods) {
          api[name] = (...args: unknown[]) => {
            assertCurrent();

            const active = this.sessions.get(target);

            if (active?.methods !== methods) {
              throw new Error(`Plugin API '${target}' is no longer available.`);
            }

            return method(...args);
          };
        }

        return api as T;
      },
      onChange: (handler) => {
        assertCurrent();

        return this.events.register(pluginId, 'change', (change) => {
          if (current() && change.pluginId !== pluginId) {
            return handler(change);
          }
        });
      },
      on: <T>(
        target: string,
        event: string,
        handler: (payload: T) => void | Promise<void>
      ) => {
        assertCurrent();

        return this.events.register(
          pluginId,
          eventKey(target, event),
          (payload) => {
            if (current() && session.loaded) {
              return handler(payload as T);
            }
          }
        );
      },
      emit: async (event, payload) => {
        assertCurrent();

        if (!session.loaded) {
          throw new Error('Cannot emit events before the plugin has loaded.');
        }

        await this.events.emit(eventKey(pluginId, event), payload);
      }
    };
  };
}

export { PluginApiRegistry };
