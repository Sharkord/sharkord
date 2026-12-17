import type { EventPayloads } from '@sharkord/plugin-sdk';
import { getErrorMessage } from '@sharkord/shared';
import { logger } from '../logger';
import { EVENT_HANDLER_TIMEOUT_MS, withTimeout } from './execution-timeout';
import { isDirectMessagePayload } from './is-direct-message-payload';

type THandler<T> = (payload: T) => void | Promise<void>;

class EventBus<Events = EventPayloads> {
  constructor(private hidesDirectMessages = false) {}

  private handlers = new Map<string, Map<keyof Events, Set<THandler<never>>>>();

  public register = <E extends keyof Events & string>(
    pluginId: string,
    event: E,
    handler: THandler<Events[E]>
  ) => {
    const pluginEvents = this.handlers.get(pluginId) ?? new Map();
    const eventHandlers = pluginEvents.get(event) ?? new Set();

    eventHandlers.add(handler);
    pluginEvents.set(event, eventHandlers);
    this.handlers.set(pluginId, pluginEvents);

    return () => {
      this.unregister(pluginId, event, handler);
    };
  };

  public unregister = <E extends keyof Events & string>(
    pluginId: string,
    event: E,
    handler: THandler<Events[E]>
  ) => {
    const pluginEvents = this.handlers.get(pluginId);
    const eventHandlers = pluginEvents?.get(event);

    if (!pluginEvents || !eventHandlers) return;

    eventHandlers.delete(handler);

    if (eventHandlers.size === 0) {
      pluginEvents.delete(event);
    }

    if (pluginEvents.size === 0) {
      this.handlers.delete(pluginId);
    }
  };

  public unload = (pluginId: string) => {
    this.handlers.delete(pluginId);
  };

  private run = async <E extends keyof Events & string>(
    event: E,
    payload: Events[E],
    handlers: THandler<Events[E]>[]
  ) => {
    if (handlers.length === 0) return;

    const results = await Promise.allSettled(
      handlers.map((handler) =>
        withTimeout(
          Promise.resolve().then(() => handler(payload)),
          EVENT_HANDLER_TIMEOUT_MS,
          `[eventBus] ${event} handler exceeded timeout of ${EVENT_HANDLER_TIMEOUT_MS}ms`
        )
      )
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        logger.error(
          `[eventBus] ${event} handler failed: %s`,
          getErrorMessage(result.reason)
        );
      }
    }
  };

  public emit = async <E extends keyof Events & string>(
    event: E,
    payload: Events[E]
  ) => {
    const handlers: THandler<Events[E]>[] = [];

    for (const pluginEvents of this.handlers.values()) {
      const eventHandlers = pluginEvents.get(event);

      if (eventHandlers) {
        handlers.push(...(eventHandlers as Set<THandler<Events[E]>>));
      }
    }

    if (handlers.length === 0) return;

    if (this.hidesDirectMessages && (await isDirectMessagePayload(payload))) {
      return;
    }

    return this.run(event, payload, handlers);
  };

  public emitTo = async <E extends keyof Events & string>(
    pluginId: string,
    event: E,
    payload: Events[E]
  ) => {
    const pluginEvents = this.handlers.get(pluginId);
    const eventHandlers = pluginEvents?.get(event);

    return this.run(
      event,
      payload,
      Array.from(eventHandlers ?? []) as THandler<Events[E]>[]
    );
  };

  public clear = () => {
    this.handlers.clear();
  };

  public getListenersCount = (event: keyof Events) => {
    let total = 0;

    for (const pluginEvents of this.handlers.values()) {
      const handlers = pluginEvents.get(event);

      total += handlers?.size ?? 0;
    }

    return total;
  };

  public getPluginHandlersCount = (pluginId: string, event: keyof Events) => {
    const pluginEvents = this.handlers.get(pluginId);
    const handlers = pluginEvents?.get(event);

    return handlers?.size ?? 0;
  };

  public hasPlugin = (pluginId: string) => this.handlers.has(pluginId);
}

const eventBus = new EventBus(true);

export { eventBus, EventBus };
