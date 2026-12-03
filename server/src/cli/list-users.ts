// Prints every user to the terminal:  npm run list-users
// Terminal only on purpose: there is no API route or page that lists users.
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { listUsers } from '../repos/users.js';
import { formatUserTable } from './userTable.js';

const pool = createPool(loadConfig().databaseUrl);
try {
  console.log(formatUserTable(await listUsers(pool)));
} catch (error) {
  // A refused connection arrives with an empty message and the reason in `code`.
  const { message, code } = error as { message?: string; code?: string };
  console.error(`Could not list users: ${message || code || String(error)}`);
  console.error('Is the database running? Start it with: npm run services:up');
  process.exitCode = 1;
} finally {
  await pool.end();
}
