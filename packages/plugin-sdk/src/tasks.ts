/** a recurring server task with one schedule and at most one active run. */
export type TPluginTask = {
  /** unique name within this plugin. */
  name: string;
  /** run once when the task becomes active, before its first scheduled tick. */
  runOnStart?: boolean;
  /** the signal is aborted on cancellation or plugin unload. */
  executes: (signal: AbortSignal) => void | Promise<void>;
} & (
  | {
      /** fixed interval in milliseconds, from 1 to 2147483647. */
      intervalMs: number;
      cron?: never;
      timeZone?: never;
    }
  | {
      /** five-field cron expression with an optional leading seconds field. */
      cron: string;
      /** IANA time zone for the cron expression. Defaults to UTC. */
      timeZone?: string;
      intervalMs?: never;
    }
);
