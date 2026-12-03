// Says which back-end services are up:  npm run health-check
// The same three the page reports on: the API server, the database and email.
//
// With no argument it asks the API started by `npm run dev`, then the Docker app
// (`npm run app:up`), and uses the first that answers. To ask one address only:
//   npm run health-check -- http://localhost:8080
//
// Exits with 0 when everything is up and 1 when anything is down, so scripts can use it.
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { createHealthCheck } from '../health.js';
import { createSmtpMailer } from '../mail/mailer.js';
import { anyDown, formatHealthReport, gatherHealth } from './healthReport.js';

const NAMES = { api: 'API server', database: 'Database', email: 'Email' };
const FIXES = {
  api: 'start it with `npm run dev`, or `npm run app:up` for the Docker app',
  database: 'start it with `npm run services:up`',
  email: 'start it with `npm run services:up`',
};

const args = process.argv.slice(2);
let asked: string | undefined;
try {
  if (args.length > 1) throw new Error('too many arguments');
  if (args[0]) asked = new URL(args[0]).origin;
} catch {
  console.error('Usage: npm run health-check [-- http://localhost:8080]');
  process.exit(1);
}

const config = loadConfig();
// WEB_PORT is where docker-compose.yml publishes the Docker app; 8080 is its default there.
const apiUrls = asked
  ? [asked]
  : [`http://localhost:${config.port}`, `http://localhost:${process.env.WEB_PORT || 8080}`];

// Only connects if no API answers, so creating these costs nothing otherwise.
const pool = createPool(config.databaseUrl);
const mailer = createSmtpMailer(config);
const direct = createHealthCheck({
  database: () => pool.query('SELECT 1'),
  email: () => mailer.verify(),
});

const rows = await gatherHealth({ apiUrls, direct });
console.log(formatHealthReport(rows, NAMES, FIXES));
// Exit outright: a connection attempt that timed out may still be pending, and waiting for
// the pool to close would hold the terminal until it gives up.
process.exit(anyDown(rows) ? 1 : 0);
