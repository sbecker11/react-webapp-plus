import type { Queryable } from '../db.js';
import type { UserRow } from './users.js';

export async function insertSession(
  q: Queryable,
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await q.query('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)', [
    userId,
    tokenHash,
    expiresAt,
  ]);
}

/** The user who owns an unexpired session, or null. */
export async function findUserBySessionHash(
  q: Queryable,
  tokenHash: string,
): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(
    `SELECT u.id, u.email, u.password_hash, u.google_sub, u.display_name, u.locale, u.theme,
            u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function deleteSessionByHash(q: Queryable, tokenHash: string): Promise<void> {
  await q.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

export async function deleteSessionsForUser(q: Queryable, userId: string): Promise<void> {
  await q.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}

/** Signs the user out everywhere except the session with this token hash. */
export async function deleteOtherSessionsForUser(
  q: Queryable,
  userId: string,
  keepTokenHash: string,
): Promise<void> {
  await q.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [
    userId,
    keepTokenHash,
  ]);
}
