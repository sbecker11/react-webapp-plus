import { createPool, databaseAddress, isDatabaseUnreachable } from '../src/db.js';
import { TEST_DATABASE_URL } from './testDatabase.js';

/**
 * Runs once, before any test file. Most server tests need the test database, and without
 * it each of those files fails with its own connection error. Checking here turns that
 * into one line that says what to do, and no test runs.
 */
export default async function checkTestDatabase(): Promise<void> {
  const pool = createPool(TEST_DATABASE_URL);
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    if (!isDatabaseUnreachable(error)) throw error;
    console.error(
      `\nNo tests were run: no database answered at ${databaseAddress(TEST_DATABASE_URL)}. ` +
        'Start it with `npm run services:up`, then run the tests again.\n',
    );
    process.exit(1);
  } finally {
    await pool.end();
  }
}
