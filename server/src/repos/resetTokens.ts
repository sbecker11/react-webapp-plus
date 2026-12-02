import type { Queryable } from '../db.js';

export async function insertResetToken(
  q: Queryable,
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await q.query(
    'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash, expiresAt],
  );
}

/** Retires every outstanding token for a user, so only the newest emailed link works. */
export async function invalidateResetTokensForUser(q: Queryable, userId: string): Promise<void> {
  await q.query(
    'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
    [userId],
  );
}

/**
 * Marks a token used and returns its owner, or null if the token is unknown, expired or
 * already used. A single UPDATE, so two concurrent requests cannot both consume one token.
 */
export async function consumeResetToken(q: Queryable, tokenHash: string): Promise<string | null> {
  const { rows } = await q.query<{ user_id: string }>(
    `UPDATE password_reset_tokens
     SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [tokenHash],
  );
  return rows[0]?.user_id ?? null;
}
