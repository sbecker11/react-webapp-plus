// Stops a start command before it starts anything, when a port it needs is in use by
// something else:  npm run check-ports -w server -- <dev | services | app>
// `npm run dev` and the Docker start commands run this first. It prints who holds each
// port and exits with 1; with every port free (or already ours, for containers) it prints
// nothing and exits with 0.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Loads .env, where the ports can be changed.
import '../config.js';
import { findPortProblems, formatPortProblems, type PortNeed } from './portCheck.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const port = (name: string, fallback: number) => Number(process.env[name] || fallback);

const services: PortNeed[] = [
  { name: 'Database', port: port('POSTGRES_PORT', 5432), ownIsFine: true },
  { name: 'Mail', port: port('SMTP_PORT', 1025), ownIsFine: true },
  { name: 'Mail catcher page', port: port('MAILPIT_UI_PORT', 8025), ownIsFine: true },
];

/** The ports each start command is about to use. */
const groups: Record<string, PortNeed[]> = {
  // `npm run dev`: the two servers it starts. It does not start the containers.
  dev: [
    { name: 'API', port: port('API_PORT', 3000), ownIsFine: false },
    // Fixed in client/vite.config.ts.
    { name: 'Web app', port: 5173, ownIsFine: false },
  ],
  // `npm run services:up`
  services,
  // `npm run app:up`
  app: [...services, { name: 'Docker app', port: port('WEB_PORT', 8080), ownIsFine: true }],
};

const asked = process.argv[2] ?? '';
const needs = groups[asked];
if (!needs) {
  console.error(`Usage: check-ports <${Object.keys(groups).join(' | ')}>`);
  process.exit(2);
}

// Containers of this project carry the Compose project name from docker-compose.yml.
const compose = readFileSync(new URL('docker-compose.yml', `file://${repoRoot}`), 'utf8');
const project = /^name:\s*(\S+)/m.exec(compose)?.[1] ?? 'react-webapp-plus';

const problems = await findPortProblems(needs, { project, root: repoRoot });
if (problems.length) {
  console.error(formatPortProblems(problems));
  process.exit(1);
}
