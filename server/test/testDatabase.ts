// Loads .env, where DATABASE_URL_TEST can point the tests at another database.
import '../src/config.js';

/** The database the server tests run against. Never the one the app uses. */
export const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5432/plus_test';
