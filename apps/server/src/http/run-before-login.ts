import type { TBeforeLoginPayload } from '@sharkord/shared';
import { pluginManager } from '../plugins';
import { runHook } from '../plugins/run-hook';
import { HttpValidationError } from './errors';

const runBeforeLogin = (payload: TBeforeLoginPayload) =>
  runHook<TBeforeLoginPayload, never>({
    entries: pluginManager.getHooks('beforeLogin'),
    payload,
    reject: (message) => {
      throw new HttpValidationError('identity', message);
    }
  });

export { runBeforeLogin };
