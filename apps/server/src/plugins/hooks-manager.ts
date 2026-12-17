import type {
  TBeforeChannelCreateHook,
  TBeforeChannelDeleteHook,
  TBeforeFileSaveHook,
  TBeforeLoginHook,
  TBeforeMessageDeleteHook,
  TBeforeMessageSaveHook,
  TBeforeProfileUpdateHook,
  TBeforeReactionHook,
  TBeforeVoiceJoinHook
} from '@sharkord/shared';
import {
  HOOK_EXECUTION_TIMEOUT_MS,
  withAbortableTimeout
} from './execution-timeout';

type THookHandlers = {
  beforeFileSave: TBeforeFileSaveHook;
  beforeMessageSave: TBeforeMessageSaveHook;
  beforeChannelCreate: TBeforeChannelCreateHook;
  beforeVoiceJoin: TBeforeVoiceJoinHook;
  beforeLogin: TBeforeLoginHook;
  beforeReaction: TBeforeReactionHook;
  beforeProfileUpdate: TBeforeProfileUpdateHook;
  beforeChannelDelete: TBeforeChannelDeleteHook;
  beforeMessageDelete: TBeforeMessageDeleteHook;
};

type THookName = keyof THookHandlers;

type TBoundHook<THook> = THook extends (
  payload: infer TPayload,
  signal: AbortSignal
) => infer TResult
  ? (payload: TPayload) => TResult
  : never;

type THookEntries<TName extends THookName> = Array<{
  pluginId: string;
  handlers: TBoundHook<THookHandlers[TName]>[];
}>;

class HooksManager {
  constructor(
    private readonly getLifetime: (
      pluginId: string
    ) => AbortSignal | undefined = () => undefined
  ) {}

  private hooks = new Map<THookName, Map<string, THookHandlers[THookName][]>>();

  private byPlugin = <TName extends THookName>(name: TName) => {
    const existing = this.hooks.get(name);

    if (existing) return existing as Map<string, THookHandlers[TName][]>;

    const created = new Map<string, THookHandlers[TName][]>();

    this.hooks.set(name, created);

    return created;
  };

  public register = <TName extends THookName>(
    name: TName,
    pluginId: string,
    handler: THookHandlers[TName]
  ) => {
    const handlers = this.byPlugin(name);
    const existing = handlers.get(pluginId) ?? [];

    existing.push(handler);
    handlers.set(pluginId, existing);
  };

  public get = <TName extends THookName>(name: TName): THookEntries<TName> =>
    Array.from(this.byPlugin(name).entries()).map(([pluginId, handlers]) => ({
      pluginId,
      handlers: handlers.map((handler) => {
        const run = handler as (
          payload: never,
          signal: AbortSignal
        ) => Promise<unknown>;

        return ((payload: never) =>
          withAbortableTimeout(
            (signal) => run(payload, signal),
            HOOK_EXECUTION_TIMEOUT_MS,
            `${name} hook from plugin '${pluginId}' exceeded timeout of ${HOOK_EXECUTION_TIMEOUT_MS}ms`,
            this.getLifetime(pluginId)
          )) as TBoundHook<THookHandlers[TName]>;
      })
    }));

  public clearAll = () => {
    this.hooks.clear();
  };

  public unload = (pluginId: string) => {
    for (const handlers of this.hooks.values()) {
      handlers.delete(pluginId);
    }
  };
}

export { HooksManager };
export type { THookHandlers, THookName };
