# CLAUDE.md — react-webapp-starter

Instructions for any AI agent working in this repository. Read this before changing code.

## What this is

A small full-stack web app: accounts, login, profile, password reset by email, and
Sign in with Google. It is a starting point to build features on.

- `client/` — React 19 + TypeScript, built with Vite. Pages, i18n, CSS.
- `server/` — Express 5 + TypeScript. JSON API under `/api`.
- PostgreSQL 16 and Mailpit (a local mail catcher) run from `docker-compose.yml`.
- One `.env` at the root configures both sides. `.env.example` documents every variable.

## Commands

Run from the repository root.

| Command | What it does |
|---|---|
| `npm run services:up` | Start PostgreSQL and Mailpit, wait until healthy |
| `npm run dev` | Start API (port 3000) and web app (port 5173) with reload |
| `npm test` | Server tests (need PostgreSQL running), then client tests |
| `npm run typecheck` | Type-check both packages |
| `npm run db:migrate` | Apply pending migrations to the dev database |
| `npm run build` | Production build of both packages |

A change is not done until `npm run typecheck` and `npm test` both pass.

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
- **Migrations are append-only.** Never edit a file in `server/migrations/` that has been
  applied. Add `V00N__description.sql`; files run in name order.
- **Forms** use the `FormField` component so labels, hints and errors stay accessible.

## Security invariants — do not regress

- Passwords are stored only as scrypt hashes (`security/passwords.ts`).
- Session and reset tokens are stored only as SHA-256 hashes; the raw value exists only in the
  cookie or the email.
- The session cookie is `httpOnly`, `sameSite=lax`, and `secure` in production.
- Login gives one error for unknown email and wrong password. Password-reset request gives the
  same response whether or not the email exists.
- A reset link works once, expires, and is retired when a newer one is requested. A successful
  reset signs out every session.
- The `User` object sent to the client never contains `password_hash` or `google_sub`.
- Linking a Google identity to an existing password account clears that password and its
  sessions (see the comment in `loginWithGoogle`).
- Never log passwords, tokens, or request bodies from `/api/auth`.

Each of these has a test in `server/test/`. If you change one deliberately, change its test in
the same commit and say why.

## Testing

- **Server:** Vitest + supertest against a real PostgreSQL database (`starter_test`). Only mail
  and Google's token check are faked — see `server/test/helpers.ts`. Tests truncate tables
  before each case and run one file at a time.
- **Client:** Vitest + React Testing Library in jsdom. `src/test/helpers.tsx` mounts the whole
  app at a URL with a scripted `fetch`. Query by role and label, as a user would.

## Known gaps (not bugs — decide before building on them)

- Password sign-up does not verify the email address.
- No UI yet to set a password on a Google-only account, other than the reset email.
- Rate limiting is in-memory, so it is per process.
- No production serving of the client build, no CI pipeline, no deployment config.
