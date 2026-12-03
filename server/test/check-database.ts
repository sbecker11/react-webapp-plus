// Run by `npm test` before Vitest starts:  npm run test:check-db -w server
// Prints one line and exits with 1 when the test database is not running.
import { testDatabaseProblem } from './testDatabase.js';

const problem = await testDatabaseProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}
