import {
  STORAGE_MAX_FILE_EXPIRATION_SECONDS,
  STORAGE_MIN_FILE_EXPIRATION_SECONDS
} from '@sharkord/shared';
import { z } from 'zod';

const zFileExpirationSeconds = z
  .number()
  .int()
  .min(STORAGE_MIN_FILE_EXPIRATION_SECONDS)
  .max(STORAGE_MAX_FILE_EXPIRATION_SECONDS)
  .nullable();

export { zFileExpirationSeconds };
