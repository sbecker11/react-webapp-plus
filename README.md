# react-webapp-starter

A small full-stack starting point: React + TypeScript (Vite), Express, PostgreSQL in Docker
Compose, tests on both sides.

**Pages:** home, register, log in, profile, forgot password, reset password.
**Also:** Sign in with Google, English and Spanish via i18next, token-based CSS with light and
dark themes.

## Run it

Needs Node 22.12+ and Docker. With nvm, `nvm use` picks the version from `.nvmrc`.

```bash
cp .env.example .env
npm install
npm run services:up
npm run dev
```

- App: http://localhost:5173
- API: http://localhost:3000/api/health
- Mail catcher (password-reset emails land here): http://localhost:8025

The API applies database migrations on start in development.

## Test it

```bash
npm run typecheck
npm test
```

Server tests use the `starter_test` database in the Compose PostgreSQL, so run
`npm run services:up` first. Client tests need nothing running.

## Turn on Sign in with Google

Off by default; the pages say so and email/password works on its own.

1. In Google Cloud Console, create an OAuth client ID of type **Web application**.
2. Add `http://localhost:5173` under **Authorized JavaScript origins**.
3. Put the client ID in `.env` as `GOOGLE_CLIENT_ID=` and restart `npm run dev`.

How it works: the page shows Google's button; Google returns a signed ID token to the page; the
page posts it to `POST /api/auth/google`; the server verifies the signature and that the token
was issued for this client ID, then finds or creates the user and starts a normal session.
Registering and logging in are the same button.

## Send real email

Mail goes to Mailpit by default and never leaves your machine. To deliver for real, set
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` in `.env` to your provider's
SMTP settings. For Gmail that is `smtp.gmail.com`, port `465`, and an app password.

## Layout

```
client/src
  pages/        one file per page
  components/   Layout, FormField, GoogleSignIn, LanguageSwitcher, Alert
  auth/         AuthContext (who is signed in), ProtectedRoute
  api/          fetch wrapper and typed API calls
  locales/      en.json, es.json — every user-visible string
  styles/       tokens.css (design tokens), global.css
server/src
  http/         routes, input validation, session cookie
  services/     auth.ts — all account rules
  repos/        SQL, one file per table
  security/     password hashing, token generation
  mail/         mailer interface, SMTP implementation, email templates
  migrations/   (../migrations) versioned SQL files, applied in name order
```

## API

All bodies are JSON. Errors are `{ "error": { "code": "...", "fields"?: { ... } } }`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account, start session |
| POST | `/api/auth/login` | Start session |
| POST | `/api/auth/google` | Register or log in with a Google ID token |
| POST | `/api/auth/logout` | End session |
| POST | `/api/auth/password-reset/request` | Email a reset link |
| POST | `/api/auth/password-reset/confirm` | Set a new password with the emailed token |
| GET | `/api/me` | Current user |
| PATCH | `/api/me` | Update name or language |
| GET | `/api/config` | Public settings (Google client ID, languages) |
| GET | `/api/health` | Liveness |

## Design decisions

- **Sessions are opaque tokens in an httpOnly cookie**, stored hashed in PostgreSQL, rather than
  JWTs. Logout and password reset can then revoke sessions immediately.
- **Dev requests are same-origin.** Vite proxies `/api` to Express, so there is no CORS setup and
  the cookie just works. `sameSite=lax` is the CSRF defence.
- **The server returns error codes; the client owns all wording.** That keeps translation in one
  place.
- **Dependencies are passed in.** `createApp` and `createAuthService` take their mailer, Google
  verifier and database pool as arguments, so tests run the real code against a real database
  and fake only what leaves the machine.
- **Migrations are plain SQL files** run by a 40-line runner, tracked in `schema_migrations`.

## Known gaps

See the end of `CLAUDE.md`.
