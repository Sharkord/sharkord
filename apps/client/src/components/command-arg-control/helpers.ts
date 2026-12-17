import type { TCommandArg } from '@sharkord/shared';

type TCommandArgValues = Record<string, string>;

export const getArgDefault = (arg: TCommandArg): string | undefined => {
  if (!('default' in arg) || arg.default === undefined) return undefined;

  return String(arg.default);
};

export const getInitialCommandValues = (
  args: TCommandArg[]
): TCommandArgValues => {
  const values: TCommandArgValues = {};

  for (const arg of args) {
    const fallback = getArgDefault(arg);

    if (fallback !== undefined) {
      values[arg.name] = fallback;
    } else if (arg.type === 'boolean') {
      values[arg.name] = 'false';
    }
  }

  return values;
};

export const isCommandArgMissing = (
  arg: TCommandArg,
  value: string | undefined
) => !!arg.required && !value && getArgDefault(arg) === undefined;

export type { TCommandArgValues };
