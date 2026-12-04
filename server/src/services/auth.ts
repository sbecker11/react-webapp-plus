import type pg from 'pg';
import type { Config } from '../config.js';
import { isUniqueViolation, withTransaction } from '../db.js';
import { AppError } from '../errors.js';
import type { GoogleVerifier } from '../google.js';
import { passwordResetEmail, type Mailer } from '../mail/mailer.js';
import * as resetTokens from '../repos/resetTokens.js';
import * as sessions from '../repos/sessions.js';
import * as users from '../repos/users.js';
import { toUser, type User } from '../repos/users.js';
import { hashPassword, verifyPassword } from '../security/passwords.js';
import { hashToken, newToken } from '../security/tokens.js';

export const SUPPORTED_LOCALES = ['en', 'es'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

/** The first is the default: what an account gets when nothing else is chosen. */
export const SUPPORTED_THEMES = ['dark', 'light'] as const;
export type Theme = (typeof SUPPORTED_THEMES)[number];

export interface Session {
  /** Raw token for the cookie. Only its hash is stored. */
  token: string;
  expiresAt: Date;
}

export interface AuthDeps {
  pool: pg.Pool;
  mailer: Mailer;
  /** null when Sign in with Google is not configured. */
  verifyGoogle: GoogleVerifier | null;
  config: Pick<Config, 'appUrl' | 'sessionTtlDays' | 'resetTokenTtlMinutes'>;
}

export type AuthService = ReturnType<typeof createAuthService>;

/** All account rules live here. Routes only parse input and shape responses. */
export function createAuthService({ pool, mailer, verifyGoogle, config }: AuthDeps) {
  async function startSession(userId: string): Promise<Session> {
    const token = newToken();
    const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
    await sessions.insertSession(pool, userId, hashToken(token), expiresAt);
    return { token, expiresAt };
  }

  return {
    async register(input: {
      email: string;
      password: string;
      displayName: string;
      locale: Locale;
      theme: Theme;
    }): Promise<{ user: User; session: Session }> {
      const passwordHash = await hashPassword(input.password);
      let row;
      try {
        row = await users.insertUser(pool, {
          email: input.email,
          passwordHash,
          googleSub: null,
          displayName: input.displayName,
          locale: input.locale,
          theme: input.theme,
        });
      } catch (error) {
        // Let the database decide uniqueness: a check-then-insert would race.
        if (isUniqueViolation(error)) throw new AppError(409, 'email_taken');
        throw error;
      }
      return { user: toUser(row), session: await startSession(row.id) };
    },

    async login(input: { email: string; password: string }): Promise<{ user: User; session: Session }> {
      const row = await users.findUserByEmail(pool, input.email);
      // One error for "no such user", "Google-only account" and "wrong password",
      // so the response does not reveal which emails are registered.
      const ok = row?.password_hash ? await verifyPassword(input.password, row.password_hash) : false;
      if (!row || !ok) throw new AppError(401, 'invalid_credentials');
      return { user: toUser(row), session: await startSession(row.id) };
    },

    /**
     * Register-or-login with a Google ID token. Three cases:
     *   1. Google id already known     -> log that user in.
     *   2. Email matches a local user  -> link Google to it (see note below).
     *   3. Neither                     -> create a new account with no password.
     * Google owns a linked account's name and email: each sign-in copies them from Google,
     * and nothing here can edit them (see updateProfile). To change them, change them at
     * Google and sign in again.
     */
    async loginWithGoogle(input: {
      credential: string;
      /** The page's language and theme: used only when this sign-in creates the account. */
      locale: Locale;
      theme: Theme;
    }): Promise<{ user: User; session: Session; created: boolean }> {
      if (!verifyGoogle) throw new AppError(503, 'google_not_configured');
      const profile = await verifyGoogle(input.credential);
      if (!profile.emailVerified) throw new AppError(401, 'google_email_unverified');
      const email = profile.email.trim().toLowerCase();

      let created = false;
      let row = await users.findUserByGoogleSub(pool, profile.sub);
      if (!row) {
        const existing = await users.findUserByEmail(pool, email);
        if (existing) {
          // Password sign-up does not verify email ownership, so someone could have
          // registered this address first and be waiting for its real owner to arrive.
          // Google has proven who owns it, so on linking we drop the old password and
          // sessions. The owner can set a new password through the reset email.
          row = await withTransaction(pool, async (tx) => {
            await sessions.deleteSessionsForUser(tx, existing.id);
            // A reset link sent before linking must not put a password back afterwards.
            await resetTokens.invalidateResetTokensForUser(tx, existing.id);
            return users.linkGoogleAndClearPassword(tx, existing.id, profile.sub);
          });
        } else {
          row = await users.insertUser(pool, {
            email,
            passwordHash: null,
            googleSub: profile.sub,
            displayName: profile.name?.trim() || (email.split('@')[0] ?? email),
            locale: input.locale,
            theme: input.theme,
          });
          created = true;
        }
      }

      // Bring the account in line with Google when anything differs. A password can only
      // be left over from before Google accounts became Google-only; it goes too.
      const displayName = profile.name?.trim() || row.display_name;
      if (row.display_name !== displayName || row.email !== email || row.password_hash !== null) {
        try {
          row = await users.syncGoogleProfile(pool, row.id, { email, displayName });
        } catch (error) {
          // Another account took the new email this instant. Sign in with the old one.
          if (!isUniqueViolation(error)) throw error;
        }
      }
      return { user: toUser(row), session: await startSession(row.id), created };
    },

    async logout(token: string): Promise<void> {
      await sessions.deleteSessionByHash(pool, hashToken(token));
    },

    async userForSession(token: string): Promise<User | null> {
      const row = await sessions.findUserBySessionHash(pool, hashToken(token));
      return row ? toUser(row) : null;
    },

    /**
     * Saves whichever profile values are given. Changing the name, email or password needs
     * the current password; changing the email or password also signs out every other device.
     * An account linked to Google can change none of the three: Google owns them.
     * The language and theme are preferences: any account changes them with a session alone.
     * `sessionToken` is the session making the request: it is the one that stays signed in.
     */
    async updateProfile(
      userId: string,
      changes: {
        displayName?: string;
        locale?: Locale;
        theme?: Theme;
        email?: string;
        newPassword?: string;
        currentPassword?: string;
      },
      sessionToken: string,
    ): Promise<User> {
      const changesSignIn = changes.email !== undefined || changes.newPassword !== undefined;
      const saved = await users.findUserById(pool, userId);
      // Sending the saved name back is not a change: the profile form always sends it.
      const changesName = changes.displayName !== undefined && changes.displayName !== saved?.display_name;
      let passwordHash: string | undefined;
      if (changesSignIn || changesName) {
        // The name and email of a linked account are Google's, and it has no password here.
        if (saved?.google_sub) throw new AppError(403, 'managed_by_google');
        // A session alone is not enough here: a borrowed or stolen session must not be
        // able to take the account over by changing its email or password, or rename it.
        const ok = saved?.password_hash
          ? await verifyPassword(changes.currentPassword ?? '', saved.password_hash)
          : false;
        if (!ok) throw new AppError(403, 'wrong_current_password');
        if (changes.newPassword !== undefined) passwordHash = await hashPassword(changes.newPassword);
      }

      try {
        // One transaction: if the email turns out to be taken, nothing at all is saved.
        const row = await withTransaction(pool, async (tx) => {
          const updated = await users.updateUserProfile(tx, userId, {
            displayName: changes.displayName,
            locale: changes.locale,
            theme: changes.theme,
            email: changes.email,
            passwordHash,
          });
          if (changesSignIn) {
            await sessions.deleteOtherSessionsForUser(tx, userId, hashToken(sessionToken));
            // A reset link already sent, perhaps to the old address, must stop working.
            await resetTokens.invalidateResetTokensForUser(tx, userId);
          }
          return updated;
        });
        return toUser(row);
      } catch (error) {
        if (isUniqueViolation(error)) throw new AppError(409, 'email_taken');
        throw error;
      }
    },

    /** Always resolves the same way, whether or not the email is registered. */
    async requestPasswordReset(email: string): Promise<void> {
      const row = await users.findUserByEmail(pool, email);
      // An account linked to Google signs in with Google only: it gets no link, and no
      // password. The answer is the same, so this does not reveal how an email signs in.
      if (!row || row.google_sub) return;

      const token = newToken();
      const expiresAt = new Date(Date.now() + config.resetTokenTtlMinutes * 60 * 1000);
      await withTransaction(pool, async (tx) => {
        await resetTokens.invalidateResetTokensForUser(tx, row.id);
        await resetTokens.insertResetToken(tx, row.id, hashToken(token), expiresAt);
      });

      const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
      try {
        await mailer.send(passwordResetEmail(row.locale, row.email, link, config.resetTokenTtlMinutes));
      } catch (error) {
        // A mail failure must not turn into a different response for registered emails.
        console.error('Failed to send password reset email', error);
      }
    },

    async confirmPasswordReset(input: { token: string; password: string }): Promise<void> {
      const passwordHash = await hashPassword(input.password);
      // One transaction: the token is spent only if the password really changed.
      await withTransaction(pool, async (tx) => {
        const userId = await resetTokens.consumeResetToken(tx, hashToken(input.token));
        if (!userId) throw new AppError(400, 'reset_token_invalid');
        await users.setUserPassword(tx, userId, passwordHash);
        // Sign out everywhere: whoever prompted the reset may not be the one logged in.
        await sessions.deleteSessionsForUser(tx, userId);
      });
    },
  };
}
