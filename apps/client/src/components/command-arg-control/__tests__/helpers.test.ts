import type { TCommandArg } from '@sharkord/shared';
import { describe, expect, test } from 'bun:test';
import { getInitialCommandValues, isCommandArgMissing } from '../helpers';

describe('getInitialCommandValues', () => {
  test('should fill every argument that has a default', () => {
    const args: TCommandArg[] = [
      { name: 'count', type: 'number', default: 10 },
      { name: 'mode', type: 'string', default: 'soft' },
      { name: 'loud', type: 'boolean', default: true }
    ];

    expect(getInitialCommandValues(args)).toEqual({
      count: '10',
      mode: 'soft',
      loud: 'true'
    });
  });

  test('should start a boolean without a default as false', () => {
    expect(
      getInitialCommandValues([{ name: 'loud', type: 'boolean' }])
    ).toEqual({ loud: 'false' });
  });

  test('should leave arguments without a default blank', () => {
    expect(
      getInitialCommandValues([
        { name: 'label', type: 'string' },
        { name: 'target', type: 'user' }
      ])
    ).toEqual({});
  });
});

describe('isCommandArgMissing', () => {
  test('should flag a blank required argument', () => {
    expect(
      isCommandArgMissing({ name: 'label', type: 'string', required: true }, '')
    ).toBe(true);
    expect(
      isCommandArgMissing(
        { name: 'target', type: 'user', required: true },
        undefined
      )
    ).toBe(true);
  });

  test('should not flag a filled required argument', () => {
    expect(
      isCommandArgMissing({ name: 'target', type: 'user', required: true }, '2')
    ).toBe(false);
  });

  test('should not flag a blank optional argument', () => {
    expect(isCommandArgMissing({ name: 'label', type: 'string' }, '')).toBe(
      false
    );
  });

  // the server fills it in from the default
  test('should not flag a blank required argument that has a default', () => {
    expect(
      isCommandArgMissing(
        { name: 'count', type: 'number', required: true, default: 10 },
        ''
      )
    ).toBe(false);
  });
});
