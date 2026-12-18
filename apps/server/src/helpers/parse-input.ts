import type z from 'zod';
import { invariant } from '../utils/invariant';

const parseInput = <T extends z.ZodType>(
  schema: T,
  input: unknown
): z.output<T> => {
  const result = schema.safeParse(input);

  invariant(result.success, {
    code: 'BAD_REQUEST',
    message: result.error?.issues
      .map(({ path, message }) =>
        path.length > 0 ? `${path.join('.')}: ${message}` : message
      )
      .join(', ')
  });

  return result.data;
};

export { parseInput };
