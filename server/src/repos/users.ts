import type { Queryable } from '../db.js';

/** A row as stored. Never leaves the server. */
export interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  display_name: string;
  locale: string;
  created_at: Date;
}

/** The shape sent to the client. Contains no secrets. */
export interface User {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  hasPassword: boolean;
  googleLinked: boolean;
  createdAt: string;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    locale: row.locale,
    hasPassword: row.password_hash !== null,
    googleLinked: row.google_sub !== null,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = 'id, email, password_hash, google_sub, display_name, locale, created_at';

export async function insertUser(
  q: Queryable,
  input: {
    email: string;
    passwordHash: string | null;
    googleSub: string | null;
    displayName: string;
    locale: string;
  },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `INSERT INTO users (email, password_hash, google_sub, display_name, locale)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNS}`,
    [input.email, input.passwordHash, input.googleSub, input.displayName, input.locale],
  );
  return rows[0]!;
}

export async function findUserByEmail(q: Queryable, email: string): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE email = $1`, [email]);
  return rows[0] ?? null;
}

export async function findUserByGoogleSub(q: Queryable, sub: string): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE google_sub = $1`, [
    sub,
  ]);
  return rows[0] ?? null;
}

/** Attaches a Google identity and removes any password (see AuthService.loginWithGoogle). */
export async function linkGoogleAndClearPassword(
  q: Queryable,
  userId: string,
  googleSub: string,
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users SET google_sub = $2, password_hash = NULL, updated_at = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [userId, googleSub],
  );
  return rows[0]!;
}

export async function updateUserProfile(
  q: Queryable,
  userId: string,
  changes: { displayName?: string; locale?: string },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users
     SET display_name = COALESCE($2, display_name),
         locale       = COALESCE($3, locale),
         updated_at   = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [userId, changes.displayName ?? null, changes.locale ?? null],
  );
  return rows[0]!;
}

export async function setUserPassword(
  q: Queryable,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await q.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [
    userId,
    passwordHash,
  ]);
}
