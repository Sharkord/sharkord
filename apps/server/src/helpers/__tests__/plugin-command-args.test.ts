import type { TCommandArg } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { assertValidCommandArgs } from '../plugin-command-args';

const check = (arg: unknown) => () =>
  assertValidCommandArgs('cmd', [arg as TCommandArg]);

describe('assertValidCommandArgs', () => {
  test('should accept a well formed declaration of every type', () => {
    expect(() =>
      assertValidCommandArgs('cmd', [
        {
          name: 'a',
          type: 'string',
          choices: [{ value: 'x', label: 'X' }],
          default: 'x'
        },
        {
          name: 'b',
          type: 'number',
          min: 1,
          max: 5,
          integer: true,
          default: 3
        },
        { name: 'c', type: 'boolean', default: false },
        { name: 'd', type: 'user' },
        { name: 'e', type: 'channel', channelTypes: ['TEXT' as never] },
        { name: 'f', type: 'role' }
      ])
    ).not.toThrow();
  });

  test('should refuse an argument without a name', () => {
    expect(check({ type: 'string' })).toThrow('needs a name');
  });

  test('should refuse an unknown type', () => {
    expect(check({ name: 'a', type: 'date' })).toThrow("unknown type 'date'");
  });

  test('should refuse empty choices', () => {
    expect(check({ name: 'a', type: 'string', choices: [] })).toThrow(
      'choices must be a non-empty list'
    );
  });

  test('should refuse limits that cannot be met', () => {
    expect(check({ name: 'a', type: 'number', min: 5, max: 1 })).toThrow(
      'min cannot be greater than max'
    );
    expect(
      check({ name: 'a', type: 'string', minLength: 5, maxLength: 1 })
    ).toThrow('minLength cannot be greater than maxLength');
  });

  test('should refuse an unknown channel type', () => {
    expect(
      check({ name: 'a', type: 'channel', channelTypes: ['FORUM'] })
    ).toThrow('unknown channel type');
  });

  test('should refuse a default on a picker', () => {
    expect(check({ name: 'a', type: 'user', default: 1 })).toThrow(
      'pickers cannot have a default'
    );
  });

  test('should refuse a default the argument itself would refuse', () => {
    expect(
      check({
        name: 'a',
        type: 'string',
        choices: [{ value: 'x', label: 'X' }],
        default: 'y'
      })
    ).toThrow('default does not match');
    expect(check({ name: 'a', type: 'number', max: 5, default: 9 })).toThrow(
      'default does not match'
    );
    expect(check({ name: 'a', type: 'string', default: 3 })).toThrow(
      'default does not match'
    );
  });
});
