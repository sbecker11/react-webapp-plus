import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, databaseAddress, isDatabaseUnreachable } from './db.js';
import { createGoogleVerifier } from './google.js';
import { createHealthCheck } from './health.js';
import { createSmtpMailer } from './mail/mailer.js';
import { migrate } from './migrate.js';
import { createAuthService } from './services/auth.js';

// Composition root: the only place that reads the environment and wires real dependencies.
const config = loadConfig();
const pool = createPool(config.databaseUrl);

/** With no database there is nothing to serve: say so in one line instead of a stack trace. */
function stopWithoutDatabase(error: unknown): never {
  if (!isDatabaseUnreachable(error)) throw error;
  console.error(
    `The API did not start: no database answered at ${databaseAddress(config.databaseUrl)}. ` +
      'Start it with `npm run services:up`, then restart `npm run dev`.',
  );
  process.exit(1);
}

// Convenience for local work. In production, run `npm run db:migrate` as a deploy step instead.
if (config.nodeEnv !== 'production') {
  const ran = await migrate(pool).catch(stopWithoutDatabase);
  if (ran.length) console.log(`Applied migrations: ${ran.join(', ')}`);
}

const mailer = createSmtpMailer(config);
const auth = createAuthService({
  pool,
  mailer,
  verifyGoogle: config.googleClientId ? createGoogleVerifier(config.googleClientId) : null,
  config,
});

const health = createHealthCheck({
  database: () => pool.query('SELECT 1'),
  email: () => mailer.verify(),
});

const server = createApp({ auth, health, config }).listen(config.port, (error?: Error) => {
  // Express calls this when listening fails too, and then passes the reason.
  if (error) {
    const inUse = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(
      inUse
        ? `Port ${config.port} is already in use, so the API did not start. Is another copy running?`
        : `The API did not start: ${error.message}`,
    );
    process.exit(1);
  }
  console.log(`API listening on http://localhost:${config.port}`);
  if (!config.googleClientId) console.log('Sign in with Google is off (GOOGLE_CLIENT_ID is empty).');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
  });
}
