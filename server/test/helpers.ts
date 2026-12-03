import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { AppError } from '../src/errors.js';
import type { GoogleProfile } from '../src/google.js';
import { createHealthCheck } from '../src/health.js';
import type { MailMessage } from '../src/mail/mailer.js';
import { migrate } from '../src/migrate.js';
import { createAuthService } from '../src/services/auth.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5432/plus_test';

/**
 * The real app on a real PostgreSQL test database. Only the two things that leave the
 * machine are faked: outgoing mail (captured in `outbox`) and Google's token check
 * (`googleAccounts` maps a fake credential string to the profile Google would return).
 * Set `outage.database` or `outage.email` to make the health check see that service as down.
 */
export async function createTestContext() {
  const pool = createPool(TEST_DATABASE_URL);
  await migrate(pool);

  const outbox: MailMessage[] = [];
  const googleAccounts = new Map<string, GoogleProfile>();
  const outage = { database: false, email: false };
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL });

  const auth = createAuthService({
    pool,
    config,
    mailer: {
      async send(message) {
        outbox.push(message);
      },
      async verify() {},
    },
    verifyGoogle: async (credential) => {
      const profile = googleAccounts.get(credential);
      if (!profile) throw new AppError(401, 'google_token_invalid');
      return profile;
    },
  });
  const down = (service: string) => Promise.reject(new Error(`${service} is down`));
  const health = createHealthCheck(
    {
      database: () => (outage.database ? down('database') : pool.query('SELECT 1')),
      email: () => (outage.email ? down('email') : Promise.resolve()),
    },
    // No caching, so each request in a test sees the outage it just set.
    { cacheMs: 0 },
  );
  const app = createApp({ auth, health, config: { ...config, googleClientId: 'test-client-id' } });

  return {
    app,
    pool,
    outbox,
    googleAccounts,
    outage,
    /** A client that keeps cookies between requests, like a browser. */
    browser: () => request.agent(app),
    /** Empties every table. Call before each test. */
    async reset() {
      await pool.query('TRUNCATE users CASCADE');
      outbox.length = 0;
      googleAccounts.clear();
      outage.database = false;
      outage.email = false;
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
