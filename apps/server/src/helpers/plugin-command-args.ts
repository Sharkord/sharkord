import {
  ChannelType,
  DELETED_USER_IDENTITY_AND_NAME,
  PICKER_ARG_TYPES,
  type TCommandArg
} from '@sharkord/shared';
import { inArray } from 'drizzle-orm';
import z from 'zod';
import { db } from '../db';
import { getChannelsForUser } from '../db/queries/channels';
import { roles, users } from '../db/schema';
import { invariant } from '../utils/invariant';

const ARG_TYPES = new Set<TCommandArg['type']>([
  'string',
  'number',
  'boolean',
  ...PICKER_ARG_TYPES
]);

const CHANNEL_TYPES = new Set<string>(Object.values(ChannelType));

const withChoices = <T extends z.ZodType<string | number>>(
  schema: T,
  choices: { value: string | number }[] | undefined
) => {
  if (!choices) return schema;

  const values = choices.map(({ value }) => value);

  return schema.refine((value) => values.includes(value), {
    message: `must be one of ${values.join(', ')}`
  });
};

const buildArgSchema = (arg: TCommandArg) => {
  if (arg.type === 'number') {
    let schema = z.coerce.number({ error: 'must be a number' });

    if (arg.integer) {
      schema = schema.int({ error: 'must be a whole number' });
    }

    if (arg.min !== undefined) {
      schema = schema.min(arg.min, { error: `must be at least ${arg.min}` });
    }

    if (arg.max !== undefined) {
      schema = schema.max(arg.max, { error: `must be at most ${arg.max}` });
    }

    return withChoices(schema, arg.choices);
  }

  if (arg.type === 'boolean') {
    return z.union(
      [
        z.boolean(),
        z.enum(['true', 'false']).transform((value) => value === 'true')
      ],
      { error: 'must be true or false' }
    );
  }

  if (PICKER_ARG_TYPES.has(arg.type)) {
    return z.coerce
      .number()
      .int()
      .positive({ error: `must be a ${arg.type}` });
  }

  let schema = z.string({ error: 'must be text' });

  if (arg.type !== 'string') return schema;

  if (arg.minLength !== undefined) {
    schema = schema.min(arg.minLength, {
      error: `must be at least ${arg.minLength} characters`
    });
  }

  if (arg.maxLength !== undefined) {
    schema = schema.max(arg.maxLength, {
      error: `must be at most ${arg.maxLength} characters`
    });
  }

  return withChoices(schema, arg.choices);
};

const buildCommandArgsSchema = (args: TCommandArg[]) =>
  z.object(
    Object.fromEntries(
      args.map((arg) => [
        arg.name,
        arg.required ? buildArgSchema(arg) : buildArgSchema(arg).optional()
      ])
    )
  );

const withDefaults = (args: TCommandArg[], raw: Record<string, unknown>) => {
  const filled = { ...raw };

  for (const arg of args) {
    const value = filled[arg.name];
    const isEmpty = value === undefined || value === '';

    if (isEmpty && 'default' in arg && arg.default !== undefined) {
      filled[arg.name] = arg.default;
    }
  }

  return filled;
};

const getPickedIds = (
  args: TCommandArg[],
  values: Record<string, unknown>,
  type: TCommandArg['type']
) =>
  args
    .filter((arg) => arg.type === type)
    .map(({ name }) => values[name])
    .filter((value): value is number => typeof value === 'number');

const findMissingPickedIds = async (
  args: TCommandArg[],
  values: Record<string, unknown>,
  userId: number
) => {
  const userIds = getPickedIds(args, values, 'user');
  const roleIds = getPickedIds(args, values, 'role');
  const hasChannels = args.some(({ type }) => type === 'channel');

  const [foundUsers, foundRoles, visibleChannels] = await Promise.all([
    userIds.length > 0
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, userIds))
      : [],
    roleIds.length > 0
      ? db
          .select({ id: roles.id })
          .from(roles)
          .where(inArray(roles.id, roleIds))
      : [],
    hasChannels ? getChannelsForUser(userId) : []
  ]);

  const liveUserIds = new Set(
    foundUsers
      .filter(({ name }) => name !== DELETED_USER_IDENTITY_AND_NAME)
      .map(({ id }) => id)
  );
  const roleIdSet = new Set(foundRoles.map(({ id }) => id));
  const channelsById = new Map(
    visibleChannels
      .filter(({ isDm }) => !isDm)
      .map((channel) => [channel.id, channel])
  );

  return args.filter((arg) => {
    const value = values[arg.name];

    if (typeof value !== 'number') return false;

    if (arg.type === 'user') return !liveUserIds.has(value);
    if (arg.type === 'role') return !roleIdSet.has(value);
    if (arg.type !== 'channel') return false;

    const channel = channelsById.get(value);

    if (!channel) return true;

    return (
      !!arg.channelTypes &&
      !arg.channelTypes.includes(channel.type as ChannelType)
    );
  });
};

const parsePluginCommandArgs = async (
  commandName: string,
  args: TCommandArg[] | undefined,
  raw: Record<string, unknown>,
  userId: number
): Promise<Record<string, unknown>> => {
  if (!args?.length) return raw;

  const filled = withDefaults(args, raw);
  const missing = args.filter(
    ({ name, required }) =>
      required && (filled[name] === undefined || filled[name] === '')
  );

  invariant(missing.length === 0, {
    code: 'BAD_REQUEST',
    message: `/${commandName}: ${missing
      .map(({ name }) => `${name} is required`)
      .join(', ')}`
  });

  const result = buildCommandArgsSchema(args).safeParse(filled);

  invariant(result.success, {
    code: 'BAD_REQUEST',
    message: `/${commandName}: ${result.error?.issues
      .map(
        (issue) =>
          `${issue.path.join('.') || 'argument'} ${issue.message.toLowerCase()}`
      )
      .join(', ')}`
  });

  const notFound = await findMissingPickedIds(args, result.data, userId);

  invariant(notFound.length === 0, {
    code: 'BAD_REQUEST',
    message: `/${commandName}: ${notFound
      .map(({ name }) => `${name} was not found`)
      .join(', ')}`
  });

  return result.data;
};

const assertValidCommandArgs = (commandName: string, args: unknown) => {
  if (args === undefined) return;

  if (!Array.isArray(args)) {
    throw new Error(`command '${commandName}': args must be an array.`);
  }

  for (const arg of args as TCommandArg[]) {
    const fail = (reason: string) => {
      throw new Error(
        `command '${commandName}', arg '${arg?.name}': ${reason}`
      );
    };

    if (!arg || typeof arg.name !== 'string' || arg.name.length === 0) {
      fail('needs a name.');
    }

    if (!ARG_TYPES.has(arg.type)) {
      fail(`unknown type '${String(arg.type)}'.`);
    }

    if (arg.type === 'string' || arg.type === 'number') {
      if (
        arg.choices !== undefined &&
        (!Array.isArray(arg.choices) || arg.choices.length === 0)
      ) {
        fail('choices must be a non-empty list.');
      }
    }

    if (
      arg.type === 'number' &&
      arg.min !== undefined &&
      arg.max !== undefined &&
      arg.min > arg.max
    ) {
      fail('min cannot be greater than max.');
    }

    if (
      arg.type === 'string' &&
      arg.minLength !== undefined &&
      arg.maxLength !== undefined &&
      arg.minLength > arg.maxLength
    ) {
      fail('minLength cannot be greater than maxLength.');
    }

    if (
      arg.type === 'channel' &&
      arg.channelTypes !== undefined &&
      !arg.channelTypes.every((type) => CHANNEL_TYPES.has(type))
    ) {
      fail('channelTypes has an unknown channel type.');
    }

    if ('default' in arg && arg.default !== undefined) {
      if (PICKER_ARG_TYPES.has(arg.type)) {
        fail('pickers cannot have a default.');
      }

      if (!buildArgSchema(arg).safeParse(arg.default).success) {
        fail('default does not match the type, choices or limits.');
      }
    }
  }
};

const redactCommandArgs = (
  definitions: TCommandArg[] | undefined,
  args: Record<string, unknown>
) => {
  const logged = { ...args };

  for (const { name, sensitive } of definitions ?? []) {
    if (sensitive && Object.hasOwn(logged, name)) {
      logged[name] = '****';
    }
  }

  return logged;
};

const redactCommandText = (
  commandName: string,
  definitions: TCommandArg[] | undefined,
  args: string[]
) => {
  const tokens = args.map((value, index) => {
    if (definitions?.[index]?.sensitive) return '****';
    if (value === '' || /[\s"']/.test(value)) return JSON.stringify(value);

    return value;
  });

  return [`/${commandName}`, ...tokens].join(' ');
};

export {
  assertValidCommandArgs,
  parsePluginCommandArgs,
  redactCommandArgs,
  redactCommandText
};
