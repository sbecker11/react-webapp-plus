import { createHash, randomBytes } from 'node:crypto';

/** A 256-bit random token, safe to put in a cookie or a URL. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Tokens are high-entropy, so a fast hash is enough. Only the hash is stored;
 * the raw token exists only in the user's cookie or email.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
