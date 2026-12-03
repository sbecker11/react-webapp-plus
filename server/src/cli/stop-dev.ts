// Stops what `npm run dev` started, from any terminal:  npm run dev:stop
// That is the API and the web app. The database and mail containers keep running;
// `npm run stop` stops those too, along with the Docker app.
//
// Only servers running from this project's folder are stopped. If another program holds
// one of the ports, it is reported and left alone.
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { formatStopReport, stopDevServers } from './stopDev.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

const results = await stopDevServers(repoRoot, [
  { name: 'API', port: loadConfig().port },
  // Fixed in client/vite.config.ts.
  { name: 'Web app', port: 5173 },
]);
console.log(formatStopReport(results));
