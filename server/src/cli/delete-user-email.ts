// Deletes one user, found by email:  npm run delete-user-email -- someone@example.com
// Terminal only on purpose: there is no API route or page that deletes users.
// There is no "are you sure?" and no undo. It acts on the database named in .env.
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { deleteUserByEmail } from '../repos/users.js';

const email = process.argv[2]?.trim();
if (!email || process.argv.length > 3) {
  console.error('Usage: npm run delete-user-email -- someone@example.com');
  process.exit(1);
}

const pool = createPool(loadConfig().databaseUrl);
try {
  const deleted = await deleteUserByEmail(pool, email);
  if (deleted) {
    console.log(`Deleted ${deleted.display_name} <${deleted.email}> (id ${deleted.id}).`);
  } else {
    console.error(`No user has the email ${email}. Nothing was deleted.`);
    console.error('See who exists with: npm run list-users');
    process.exitCode = 1;
  }
} catch (error) {
  // A refused connection arrives with an empty message and the reason in `code`.
  const { message, code } = error as { message?: string; code?: string };
  console.error(`Could not delete the user: ${message || code || String(error)}`);
  console.error('Is the database running? Start it with: npm run services:up');
  process.exitCode = 1;
} finally {
  await pool.end();
}
