import type { Queryable } from '../db.js';

/** A row as stored. Never leaves the server. */
export interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  display_name: string;
  locale: string;
  theme: string;
  created_at: Date;
}

/** The shape sent to the client. Contains no secrets. */
export interface User {
  id: string;
  email: string;
  displayName: string;
  locale: string;
  theme: string;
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
    theme: row.theme,
    hasPassword: row.password_hash !== null,
    googleLinked: row.google_sub !== null,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = 'id, email, password_hash, google_sub, display_name, locale, theme, created_at';

export async function insertUser(
  q: Queryable,
  input: {
    email: string;
    passwordHash: string | null;
    googleSub: string | null;
    displayName: string;
    locale: string;
    theme: string;
  },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `INSERT INTO users (email, password_hash, google_sub, display_name, locale, theme)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLUMNS}`,
    [input.email, input.passwordHash, input.googleSub, input.displayName, input.locale, input.theme],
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

/**
 * Makes a linked account match what Google reports: its name and email, and no password.
 * An email that another account here already uses is not taken over; the old one stays.
 */
export async function syncGoogleProfile(
  q: Queryable,
  userId: string,
  profile: { email: string; displayName: string },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users
     SET display_name  = $2,
         email         = CASE
                           WHEN EXISTS (SELECT 1 FROM users other WHERE other.email = $3 AND other.id <> $1)
                           THEN email
                           ELSE $3
                         END,
         password_hash = NULL,
         updated_at    = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [userId, profile.displayName, profile.email],
  );
  return rows[0]!;
}

export async function findUserById(q: Queryable, userId: string): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [userId]);
  return rows[0] ?? null;
}

/** Saves whichever of these are given. Anything left out keeps its stored value. */
export async function updateUserProfile(
  q: Queryable,
  userId: string,
  changes: {
    displayName?: string;
    locale?: string;
    theme?: string;
    email?: string;
    passwordHash?: string;
  },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users
     SET display_name  = COALESCE($2, display_name),
         locale        = COALESCE($3, locale),
         email         = COALESCE($4, email),
         password_hash = COALESCE($5, password_hash),
         theme         = COALESCE($6, theme),
         updated_at    = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [
      userId,
      changes.displayName ?? null,
      changes.locale ?? null,
      changes.email ?? null,
      changes.passwordHash ?? null,
      changes.theme ?? null,
    ],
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

/** What the list-users terminal command shows. Deliberately no password hash. */
export interface UserListing {
  /** The primary key. It never changes, unlike the name and email. */
  id: string;
  display_name: string;
  email: string;
  created_at: Date;
}

/** Every user, oldest first. */
export async function listUsers(q: Queryable): Promise<UserListing[]> {
  const { rows } = await q.query<UserListing>(
    'SELECT id, display_name, email, created_at FROM users ORDER BY created_at, email',
  );
  return rows;
}

/**
 * Deletes the user with exactly this email and returns who it was, or null if there is none.
 * Their sessions go with them: the tables that point at users use ON DELETE CASCADE.
 */
export async function deleteUserByEmail(q: Queryable, email: string): Promise<UserListing | null> {
  const { rows } = await q.query<UserListing>(
    'DELETE FROM users WHERE email = $1 RETURNING id, display_name, email, created_at',
    // Emails are stored trimmed and lower-cased, so look the same way.
    [email.trim().toLowerCase()],
  );
  return rows[0] ?? null;
}
