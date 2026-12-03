import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { AppError } from '../src/errors.js';
import type { GoogleProfile } from '../src/google.js';
import type { MailMessage } from '../src/mail/mailer.js';
import { migrate } from '../src/migrate.js';
import { createAuthService } from '../src/services/auth.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5432/plus_test';

/**
 * The real app on a real PostgreSQL test database. Only the two things that leave the
 * machine are faked: outgoing mail (captured in `outbox`) and Google's token check
 * (`googleAccounts` maps a fake credential string to the profile Google would return).
 */
export async function createTestContext() {
  const pool = createPool(TEST_DATABASE_URL);
  await migrate(pool);

  const outbox: MailMessage[] = [];
  const googleAccounts = new Map<string, GoogleProfile>();
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL });

  const auth = createAuthService({
    pool,
    config,
    mailer: {
      async send(message) {
        outbox.push(message);
      },
    },
    verifyGoogle: async (credential) => {
      const profile = googleAccounts.get(credential);
      if (!profile) throw new AppError(401, 'google_token_invalid');
      return profile;
    },
  });
  const app = createApp({ auth, config: { ...config, googleClientId: 'test-client-id' } });

  return {
    app,
    pool,
    outbox,
    googleAccounts,
    /** A client that keeps cookies between requests, like a browser. */
    browser: () => request.agent(app),
    /** Empties every table. Call before each test. */
    async reset() {
      await pool.query('TRUNCATE users CASCADE');
      outbox.length = 0;
      googleAccounts.clear();
    },
    async close() {
      await pool.end();
    },
  };
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;

export const alice = {
  email: 'alice@example.test',
  password: 'correct-horse-battery',
  displayName: 'Alice Example',
};

export const bob = {
  email: 'bob@example.test',
  password: 'staple-battery-horse',
  displayName: 'Bob Example',
};

/** Pulls the reset token out of the link in a captured email. */
export function resetTokenFrom(message: MailMessage): string {
  const match = /reset-password\?token=([\w-]+)/.exec(message.text);
  if (!match?.[1]) throw new Error('No reset link found in email');
  return match[1];
}
