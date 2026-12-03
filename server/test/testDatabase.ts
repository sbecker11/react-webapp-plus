// Loads .env, where DATABASE_URL_TEST can point the tests at another database.
import '../src/config.js';
import { createPool, describeConnectionFailure } from '../src/db.js';

/** The database the server tests run against. Never the one the app uses. */
export const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5432/plus_test';

/**
 * What to tell the person when the test database cannot be used, or null when it can:
 * nothing answered, or a PostgreSQL answered and turned the connection down.
 * Any other failure is thrown as it is.
 */
export async function testDatabaseProblem(): Promise<string | null> {
  const pool = createPool(TEST_DATABASE_URL);
  try {
    await pool.query('SELECT 1');
    return null;
  } catch (error) {
    const problem = describeConnectionFailure(error, TEST_DATABASE_URL, 'npm run services:up');
    if (!problem) throw error;
    return `No tests were run: ${problem} Then run the tests again.`;
  } finally {
    await pool.end();
  }
}
