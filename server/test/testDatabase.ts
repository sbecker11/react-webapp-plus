// Loads .env, where DATABASE_URL_TEST can point the tests at another database.
import '../src/config.js';
import { createPool, databaseAddress, isDatabaseUnreachable } from '../src/db.js';

/** The database the server tests run against. Never the one the app uses. */
export const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5432/plus_test';

/**
 * What to tell the person when the test database does not answer, or null when it does.
 * Any other failure, such as a test database that does not exist, is thrown as it is.
 */
export async function testDatabaseProblem(): Promise<string | null> {
  const pool = createPool(TEST_DATABASE_URL);
  try {
    await pool.query('SELECT 1');
    return null;
  } catch (error) {
    if (!isDatabaseUnreachable(error)) throw error;
    return (
      `No tests were run: no database answered at ${databaseAddress(TEST_DATABASE_URL)}. ` +
      'Start it with `npm run services:up`, then run the tests again.'
    );
  } finally {
    await pool.end();
  }
}
