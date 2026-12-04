# CLAUDE.md — react-webapp-plus

Instructions for any AI agent working in this repository. Read this before changing code.

## What this is

A small full-stack web app: accounts, login, profile, password reset by email, and
Sign in with Google. It is a starting point to build features on.

- `client/` — React 19 + TypeScript, built with Vite. Pages, i18n, CSS.
- `server/` — Express 5 + TypeScript. JSON API under `/api`.
- PostgreSQL 16 and Mailpit (a local mail catcher) run from `docker-compose.yml`.
- Ports are the usual defaults (web 5173, API 3000, PostgreSQL 5432). The sibling project
  react-webapp-basic takes 5175, 3002 and 5433 so the two run side by side; keep them apart.
  The session cookie is named `plus_sid` for the same reason: cookies ignore the port.
- One `.env` at the root configures both sides. `.env.example` documents every variable.
  (The containerised run takes its settings from `docker-compose.yml` instead.)
- `client/vite.config.ts` reads that `.env` itself, for the ports only. Do not switch it to
  Vite's `loadEnv`: that copies `NODE_ENV=development` from the file into `vite build`, which
  then ships React's development build (about 500 kB instead of under 300 kB).

## Commands

Run from the repository root.

| Command | What it does |
|---|---|
| `npm run services:up` | Start PostgreSQL and Mailpit, wait until healthy |
| `npm run dev` | Start API (port 3000) and web app (port 5173) with reload, then open the app in the browser once the API answers (`BROWSER=none` to skip; the plugin is in `client/vite.config.ts`). The same plugin holds `/api` requests until the API first answers, so a page left open from the last run does not report an outage |
| `npm run dev:stop` | Stop the API and web app that `npm run dev` started, from any terminal. Containers keep running |
| `npm run stop` | Stop everything from any terminal: the dev servers, the containerised app, PostgreSQL and Mailpit. Data is kept |
| `npm run list-users` | Print every user's id, name, email and creation date in the terminal |
| `npm run delete-user-email -- someone@example.com` | Delete the user with that email, and their sessions. No confirmation, no undo |
| `npm run health-check` | Say which back-end services are up (API server, database, email), and how to start the rest. Exit code 1 if any is down |
| `npm test` | Server tests (need PostgreSQL running; `npm test` checks first with `server/test/check-database.ts` and stops with one line if it is not; `globalSetup.ts` does the same when Vitest is started directly), then client tests, each followed by a coverage report |
| `npm run typecheck` | Type-check both packages |
| `npm run db:migrate` | Apply pending migrations to the dev database |
| `npm run build` | Production build of both packages |
| `npm run app:up` | Build images and run the whole app in Docker at http://localhost:8080 |
| `npm run app:down` | Stop the containerised app (and PostgreSQL and Mailpit) |

A change is not done until `npm run typecheck` and `npm test` both pass.

There are two run configurations (README, "Run it"): `npm run dev` from source for daily work,
and the Compose `app` profile for the production build. A change to a `Dockerfile`,
`client/nginx.conf`, `docker-compose.yml`, or to anything that behaves differently under
`NODE_ENV=production` is not done until `npm run app:up` succeeds and the changed behaviour
has been checked at http://localhost:8080. Plain `docker compose up` must keep starting only
`db` and `mail`; new app services go under the `app` profile.

## How to work here

1. **Spec first.** For any new feature, write or update a short spec (behaviour, acceptance
   criteria, what is out of scope) and get it agreed before writing code.
2. **Test with the change.** Each acceptance criterion becomes a test. Add the test in the same
   change as the code.
3. **Never weaken a test to make it pass.** If a test fails, fix the code, or stop and explain
   why the test is wrong. Do not delete, skip or loosen assertions without saying so.
4. **Keep diffs small and in scope.** Do not refactor, rename or reformat things the task did
   not ask for.
5. **No new dependency without a reason** stated in the change description.

## Architecture rules

Server request path: `http/*Routes.ts` → `services/auth.ts` → `repos/*.ts` → PostgreSQL.

- **Routes** parse input with a zod schema (`http/validation.ts`) and shape the response. No
  business rules, no SQL.
- **Services** hold every business rule. They receive their dependencies (pool, mailer, Google
  verifier, config) as arguments; they never read `process.env`.
- **Repos** are the only place SQL lives. Every function takes a `Queryable`, so it runs the
  same inside or outside a transaction. Always use `$1` parameters, never string-built SQL.
- **`server.ts`** is the only file that reads the environment and wires real dependencies.
  `app.ts` builds the app from whatever it is given, which is how tests swap in fakes.
- **Multi-statement writes** that must succeed or fail together go in `withTransaction`.

## Conventions that are easy to break

- **No user-visible text in components.** Every string comes from
  `client/src/locales/<lang>.json` through `t('key')`. Add each new key to **every** locale file.
- **The server sends error codes, not messages.** Errors are
  `{ "error": { "code": "snake_case_code", "fields"?: {...} } }`, thrown as `AppError`. For a new
  code, add an `errors.<code>` translation in every locale file.
- **Email text** is the one exception: templates live in `server/src/mail/mailer.ts`, one per
  locale.
- **Adding a language** touches four places: a new `client/src/locales/<lang>.json`,
  `SUPPORTED_LOCALES` in `client/src/i18n.ts`, `SUPPORTED_LOCALES` in
  `server/src/services/auth.ts`, and the email templates.
- **CSS uses the tokens** in `client/src/styles/tokens.css` (`var(--color-…)`, `var(--space-…)`).
  No raw colours or pixel spacing in `global.css`. Both light and dark themes must stay readable.
  Each colour token is `light-dark(light value, dark value)`; add both values for any new
  colour. `lib/theme.ts` sets the theme by putting `data-theme` on `<html>`: dark unless
  light was chosen. The choice is also saved on the account (`users.theme`). The header's
  theme and language controls are both `<select>` menus sharing the `header-select` class.
- **Migrations are append-only.** Never edit a file in `server/migrations/` that has been
  applied. Add `V00N__description.sql`; files run in name order.
- **Forms** use the `FormField` component so labels, hints and errors stay accessible.
  It also gives every `type="password"` field its show/hide eye button; do not build a
  password input without it.
- **Every button that calls the API is disabled during an outage.** Give it
  `disabled={... || servicesDown}` with `const servicesDown = useServiceDown()`
  (`client/src/status/ServiceStatusContext.tsx`). That covers the API server and the
  database; name anything else the action needs, as in `useServiceDown('email')`.
- **A new back-end service** gets a probe in `createHealthCheck` (`server/src/server.ts`), a
  name in `SERVICE_NAMES` (`client/src/api/health.ts`), and `serviceStatus.names.<name>` and
  `serviceStatus.effects.<name>` in every locale file. `npm run health-check`
  (`server/src/cli/health-check.ts`) needs the same probe, plus a name and a start hint.
- **Dialogs** are built on `components/Modal.tsx`, which handles focus, Tab and Escape.
  `ConfirmDialog` asks a yes-or-no question; `PasswordDialog` asks for the current password.
  Mark the element that should take focus with `data-autofocus`.

## Security invariants — do not regress

- Passwords are stored only as scrypt hashes (`security/passwords.ts`).
- Session and reset tokens are stored only as SHA-256 hashes; the raw value exists only in the
  cookie or the email.
- The session cookie is `httpOnly`, `sameSite=lax`, and `secure` in production.
  `COOKIE_SECURE=false` exists only so the production build can run over plain HTTP on
  localhost; never set it in a deployed environment.
- `TRUST_PROXY` equals the real number of reverse proxies in front of the API (0 by default,
  1 under Compose). Too high and a client can forge its address and dodge rate limiting.
- The API container runs as a non-root user and publishes no port; `web` is the only way in.
- Login gives one error for unknown email and wrong password. Password-reset request gives the
  same response whether or not the email exists.
- A reset link works once, expires, and is retired when a newer one is requested. A successful
  reset signs out every session.
- Changing the name or the email (profile page) or the password (change-password page) needs
  the current password and saves nothing if it is wrong. A session alone must never be enough.
  The rule lives in `updateProfile` (`services/auth.ts`), not in the page's dialog. Sending the
  saved name back unchanged is not a change, and the language and theme need no password.
- A new email or password also signs out every other session and retires any reset link
  already sent. A new name does neither.
- An account linked to Google signs in with Google only. `updateProfile` refuses to change its
  name, email or password (`managed_by_google`); `requestPasswordReset` sends it no link, with
  the same answer as for any other email; each Google sign-in copies the name and email from
  Google and removes any password. It may change its language and theme.
- The `User` object sent to the client never contains `password_hash` or `google_sub`.
- Linking a Google identity to an existing password account clears that password, its
  sessions and any reset link already sent (see the comment in `loginWithGoogle`).
- Never log passwords, tokens, or request bodies from `/api/auth` or `PATCH /api/me`.

Each of these has a test in `server/test/`, except the container one, which is checked by
running `npm run app:up`. If you change one deliberately, change its test in
the same commit and say why.

## Testing

- **Server:** Vitest + supertest against a real PostgreSQL database (`plus_test`). Only mail
  and Google's token check are faked — see `server/test/helpers.ts`. Tests truncate tables
  before each case and run one file at a time. `ctx.outage.database = true` (or `.email`)
  makes the health check report that service as down.
- **Client:** Vitest + React Testing Library in jsdom. `src/test/helpers.tsx` mounts the whole
  app at a URL with a scripted `fetch`. Query by role and label, as a user would.
  `'GET /api/health': health('database')` scripts an outage; a handler that throws is a
  request that got no answer. `src/ServiceStatus.test.tsx` covers the outage dialog.
- **Coverage:** both `test` scripts run `vitest run --coverage` (`@vitest/coverage-v8`), set up
  in `server/vitest.config.ts` and `client/vite.config.ts`. The terminal table leaves out files
  at 100%; `coverage/index.html` in each half has every file. Files no test loads count as 0%,
  so entry points (`server.ts`, `main.tsx`, the CLI scripts) pull the totals down. There is no
  threshold, so coverage never fails a run.

## Known gaps (not bugs — decide before building on them)

- Neither password sign-up nor an email change verifies the address.
- A Google account cannot be given a password, and cannot be unlinked from Google. An email
  change at Google that collides with another account here is skipped without a message.
- `list-users` prints ids and emails to the terminal, and `delete-user-email` deletes without
  asking. Both act on the database named in `.env`: fine locally, think before pointing them
  at real data.
- The API survives the database going away, but it still will not start without it.
- `dev`, `services:up` and `app:up` run `check-ports` first (`server/src/cli/portCheck.ts`) and
  start nothing if another container or program holds a port they need. It asks Docker, then
  `lsof` and `ps`; where one is missing it reports less, never blocks more. `dev` does not
  check the database port, because `DATABASE_URL` may point at a PostgreSQL that is not this
  project's container; the API's start-up message covers a wrong database.
- `dev:stop` and `stop` find the dev servers with `lsof` and `ps`, so they are macOS and Linux
  only. `server/src/cli/processTree.ts` decides what gets stopped: only processes running from
  this folder, and never a shell or the program that launched `npm run dev`. Keep it that way.
- No container has a restart policy: one that stops stays down until it is started again.
  The page reports the outage; nothing repairs it.
- The page cannot tell a stopped API server from a stopped web server or a lost network
  connection: all three show as "API server". With the web server down a page that is
  already open says so, but a new page cannot load at all.
- An email outage is found by the health check, at most 30 seconds later. A reset link
  requested in that window still shows the usual "on its way" message and is not sent.
- Rate limiting is in-memory, so it is per process.
- The Docker images are production builds, but there is still no CI pipeline, no image
  registry, no HTTPS termination and no deployment config. The Compose file is for one
  machine: its database password is the local default and it serves plain HTTP.
