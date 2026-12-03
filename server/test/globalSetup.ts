import { testDatabaseProblem } from './testDatabase.js';

/**
 * Runs once, before any test file. Most server tests need the test database, and without
 * it each of those files fails with its own connection error. Checking here turns that
 * into one line that says what to do, and no test runs.
 *
 * `npm test` from the repository root makes the same check before Vitest starts
 * (test/check-database.ts), which keeps Vitest's own headings out of the way. This one
 * covers Vitest started any other way.
 */
export default async function checkTestDatabase(): Promise<void> {
  const problem = await testDatabaseProblem();
  if (problem) {
    console.error(`\n${problem}\n`);
    process.exit(1);
  }
}
