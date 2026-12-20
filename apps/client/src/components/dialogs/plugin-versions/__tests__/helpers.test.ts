import { expect, test } from 'bun:test';
import { getDowngrade } from '../helpers';

test('only downgrades across majors require acknowledgement', () => {
  expect(getDowngrade('v10.0.0', '9.9.9')).toBe('major');
  expect(getDowngrade('1.10.0', '1.9.9')).toBe('minor');
  expect(getDowngrade('1.2.1', '1.2.0')).toBe('minor');
  expect(getDowngrade('1.2.0', '1.2.0-beta.1')).toBe('minor');
  expect(getDowngrade('1.0.0', '2.0.0')).toBeUndefined();
  expect(getDowngrade('1.0.0', '1.0.0')).toBeUndefined();
  expect(getDowngrade(undefined, '1.0.0')).toBeUndefined();
});
