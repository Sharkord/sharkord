import { sha256 } from '@sharkord/shared';
import { randomBytes } from 'crypto';
import { db } from '../db';
import { passwordRecoveryCodes } from '../db/schema';

type TRecoveryCodeType = (typeof passwordRecoveryCodes.$inferSelect)['type'];

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 28;
const CODE_GROUP_SIZE = 4;
const RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes in milliseconds

const hashRecoveryCode = (code: string) =>
  sha256(code.toUpperCase().replace(/[^0-9A-Z]/g, ''));

const generateRecoveryCode = async () => {
  const groups: string[] = [];
  let group = '';

  for (const byte of randomBytes(CODE_LENGTH)) {
    group += CODE_ALPHABET[byte & 31];

    if (group.length === CODE_GROUP_SIZE) {
      groups.push(group);
      group = '';
    }
  }

  const code = groups.join('-');

  return { code, codeHash: await hashRecoveryCode(code) };
};

const issueRecoveryCode = async (userId: number, type: TRecoveryCodeType) => {
  const { code, codeHash } = await generateRecoveryCode();
  const createdAt = Date.now();
  const expiresAt = type === 'reset' ? createdAt + RESET_CODE_TTL_MS : null;

  await db
    .insert(passwordRecoveryCodes)
    .values({ userId, type, codeHash, expiresAt, createdAt })
    .onConflictDoUpdate({
      target: [passwordRecoveryCodes.userId, passwordRecoveryCodes.type],
      set: { codeHash, expiresAt, createdAt }
    })
    .run();

  return { code, expiresAt };
};

export { generateRecoveryCode, hashRecoveryCode, issueRecoveryCode };
