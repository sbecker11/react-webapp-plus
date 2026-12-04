# react-webapp-plus

A small full-stack starting point: React + TypeScript (Vite), Express, PostgreSQL in Docker
Compose, tests on both sides.

**Pages:** home, register, log in, profile, change password, forgot password, reset password.
**Also:** Sign in with Google, English and Spanish via i18next, token-based CSS.
**Light and dark themes.** Dark is the default. The theme is chosen from a menu in the header
of every page, next to the language menu, signed in or not. The choice is kept in the browser
(`localStorage`), so it is still there after you log out, and when you are signed in it is
also saved on your account, so it follows you to other browsers. A new account starts with
the theme the page was showing.
**Profile:** change your name and email. Saving opens a dialog that asks for your current
password; nothing is sent until you give it, and a wrong one keeps the dialog open for another
try. A new email also signs out your other devices. Save changes stays disabled, and grey,
until something differs from what is saved. The language is changed with the menu in the
header, which also saves it on your account when you are signed in, with nothing asked.
**Google accounts:** an account that signs in with Google shows its name and email but cannot
edit them, and has no password here: no Password section, no reset email. The name and email
are copied from Google at every sign-in, so the way to change them is to log out, change them
at Google, and sign in again. Its profile page has nothing to save; the language and theme
are still changed in the header.
**Change password** has its own page, linked from the profile. It has three fields: current
password, new password, and the new password again; if the two do not match nothing is asked
or sent. It then asks "Change your password?" before anything is sent, and says so in a second
dialog once it is done. Your other devices are signed out.
**Password fields** have an eye button at their right edge that shows what was typed and
hides it again. Every password field has one, the dialogs' included.
**Log out** goes to the home page first, then asks "Log out?" there. Cancelling leaves you
signed in on the home page.

## Run it

There are two ways to run the app. Both use the same `docker-compose.yml`, the same PostgreSQL
database and the same mail catcher; they differ in where the app's own code runs.

| | 1. Development | 2. Everything in Docker |
|---|---|---|
| Start | `npm run services:up` then `npm run dev` | `npm run app:up` |
| Stop | Ctrl-C, then `npm run services:down` | `npm run app:down` |
| Stop from another terminal | `npm run dev:stop`, then `npm run services:down` | `npm run app:down` |
| Stop everything, either way | `npm run stop` | `npm run stop` |
| App URL | http://localhost:5173 | http://localhost:8080 |
| Use it for | Day-to-day coding | Checking the production build before it ships |
| App code runs | On your machine, from source | In containers, from built images |
| After a code change | Reloads by itself | Run `npm run app:up` again to rebuild |
| Needs on your machine | Node 22.12+ and Docker | Docker only |
| Web server | Vite dev server | nginx serving the built files |
| API | `tsx watch`, `NODE_ENV=development`, on port 3000 | Compiled JS, `NODE_ENV=production`, not reachable from the host |
| Migrations | Applied by the API when it starts | Applied by a one-shot `migrate` container before the API starts |
| Settings come from | `.env` | `docker-compose.yml` (see below) |

In both, password-reset emails land in the mail catcher at http://localhost:8025, and the
browser talks to one origin that forwards `/api` to Express — Vite's proxy in the first, nginx
in the second — so there is no CORS setup.

### 1. Development: database and mail in Docker, app on your machine

Needs Node 22.12+ and Docker. With nvm, `nvm use` picks the version from `.nvmrc`.

```bash
cp .env.example .env
npm install
npm run services:up
npm run dev
```

- App: http://localhost:5173
- API: http://localhost:3000/api/health
- Mail catcher: http://localhost:8025

`npm run dev` opens the app in your browser once the API answers. If the API has not
answered after ten seconds, the page opens anyway. To start without opening a browser:
`BROWSER=none npm run dev`.

`npm run dev`, `npm run services:up` and `npm run app:up` first check the ports they are
about to use. If another project's container or another program holds one, they name it and
stop before starting anything. A second `npm run dev` is told the first is still running.
This project's own containers that are already up are fine.

`npm run services:up` is `docker compose up -d --wait`: it starts only the `db` and `mail`
services. `npm run dev` then runs the API and the Vite dev server side by side from source,
and both restart or hot-reload when a file changes. The API applies database migrations on
start. If no database answers then, the API prints one line saying so and stops, instead of
a stack trace: run `npm run services:up` and restart `npm run dev`. It does the same when a
PostgreSQL answers but refuses the login, which usually means another project's database
has taken port 5432.

### 2. Everything in Docker: the production build

Needs only Docker. No `.env` and no `npm install`.

```bash
npm run app:up
```

- App: http://localhost:8080
- Mail catcher: http://localhost:8025

Without npm, the same thing is `docker compose --profile app up -d --build --wait`.

This builds two images and starts three more services on top of `db` and `mail`. They sit
behind a Compose profile named `app`, which is why a plain `docker compose up` does not start
them.

| Service | Image built from | What it does |
|---|---|---|
| `migrate` | `server/Dockerfile` | Applies pending migrations, then exits |
| `api` | `server/Dockerfile` | Express, compiled, running as a non-root user |
| `web` | `client/Dockerfile` | nginx: serves the built React app, forwards `/api` to `api` |

Start order is enforced: `db` healthy → `migrate` finished → `api` healthy → `web`.

Things that differ from development, on purpose:

- **Settings are in `docker-compose.yml`**, under `api: environment:`, not in `.env`. Inside
  the Compose network the database host is `db` and the mail host is `mail`, not `localhost`.
  A few values are still read from `.env` or your shell if present: `GOOGLE_CLIENT_ID`,
  `WEB_PORT` (default 8080), and the published ports for `db` and `mail`.
- **Migrations are a separate step.** A production API does not change the schema when it
  starts; `migrate` does it once, first.
- **The API has no published port.** The only way in is through `web`.
- **`COOKIE_SECURE=false` is set** because this run is plain HTTP on your machine. On a real
  deployment behind HTTPS, remove that line; a production build defaults to secure cookies.
- **`TRUST_PROXY=1` is set** because nginx sits in front of the API, so rate limiting counts
  each visitor rather than nginx.

Useful while it runs:

```bash
docker compose --profile app ps          # what is up
docker compose --profile app logs -f api # follow the API's output
```

### Using both

The two share one database volume, so an account created in one exists in the other. They
can run at the same time (different ports), but `npm run app:down` and
`npm run services:down` each stop `db` and `mail` too, which the other is using. Neither
deletes data; `docker compose --profile app down -v` does.

`npm run stop` stops all of it from any terminal: the dev servers, the Docker app, `db` and
`mail`. `npm run dev:stop` stops only the two dev servers, for when the terminal that ran
`npm run dev` is gone or buried. It stops a server only if it is running from this folder;
if another program holds port 3000 or 5173, it says so and leaves it alone. Both commands
need `lsof` and `ps`, so they work on macOS and Linux.

To sign in with Google under configuration 2, add `http://localhost:8080` to the OAuth
client's authorized JavaScript origins as well.

## Running next to react-webapp-basic

The two apps share nothing, so both can run at the same time. This one keeps the usual
default ports; react-webapp-basic uses its own:

| | react-webapp-basic | react-webapp-plus |
|---|---|---|
| Web app (`npm run dev`) | http://localhost:5175 | http://localhost:5173 |
| API (`npm run dev`) | port 3002 | port 3000 |
| PostgreSQL | port 5433 | port 5432 |
| Databases | `react_basic`, `react_basic_test` | `plus`, `plus_test` |
| Docker containers | `react-webapp-basic-db-1` | `react-webapp-plus-db-1`, `-mail-1`, `-api-1`, `-web-1` |
| Mail catcher | none | ports 1025 and 8025 |
| Everything-in-Docker app | none | http://localhost:8080 |
| Session cookie | `react_basic_sid` | `plus_sid` |

You can be signed in to both in the same browser. The cookie names differ because browsers
share cookies between every port on `localhost`.

## List the users

```bash
npm run list-users
```

Prints every user's id, name, email and creation date in the terminal, oldest first. The id
is the `users` table's primary key: it never changes, unlike the name and email. It reads
the database named in `.env`, so `npm run services:up` must be running. There is no page or
API route for this; it is a terminal command only.

## Delete a user

```bash
npm run delete-user-email -- someone@example.com
```

Deletes the user with exactly that email (capitals do not matter), along with their sessions
and reset links, and prints who was deleted. It does not ask for confirmation and cannot be
undone. An email nobody has deletes nothing and exits with an error. Like `list-users`, it is
a terminal command only and acts on the database named in `.env`.

## Check that everything is running

```bash
npm run health-check
```

Prints whether the API server, the database and email are up, and how to start whichever is
not. These are the same three services the page reports on.

```
Service     State  How it was checked
----------  -----  ---------------------------------
API server  up     answered at http://localhost:8080
Database    up     reported by the API
Email       up     reported by the API

All services are up.
```

It asks the API started by `npm run dev` first, then the Docker app from `npm run app:up`,
and uses the first that answers. If neither does, it checks the database and email itself
with the settings in `.env`, so you can see whether one of them is the reason. To ask one
address only, pass it: `npm run health-check -- http://localhost:8080`.

The command exits with 0 when everything is up and 1 when anything is down.

## Test it

```bash
npm run typecheck
npm test
```

Server tests use the `plus_test` database in the Compose PostgreSQL, so run
`npm run services:up` first. If that database does not answer, or a PostgreSQL from another
project answers on its port instead, `npm test` says so in one line and runs no tests. Client tests need nothing running, and neither half needs the API
server or mail.

`npm test` ends each half with a coverage table: per file, the share of statements, branches,
functions and lines the tests ran, and the line numbers they missed. Files at 100% are left
out of the table. The same report as browsable pages is written to `server/coverage/index.html`
and `client/coverage/index.html` (not committed). There is no minimum: low coverage does not
fail the run.

## Turn on Sign in with Google

Off by default; the pages say so and email/password works on its own.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or pick a project.
2. Open **Google Auth Platform** (also reached as **APIs & Services → OAuth consent screen**)
   and set it up if asked: an app name, your email, audience **External**.
3. Under **Clients**, create a client. Set **Application type** to **Web application**. The
   type cannot be changed later, and any other type (Desktop, for example) has no origins to
   register: Google then answers `Error 401: invalid_client`, "no registered origin".
4. Under **Authorized JavaScript origins** add both `http://localhost` and
   `http://localhost:5173`; Google wants the one without a port as well. Add
   `http://localhost:8080` too if you use the containerised run. Leave **Authorized redirect
   URIs** empty, and save.
5. Under **Audience**, add your own Google address to **Test users**. While the app is in
   "Testing" nobody else can sign in (`Error 403: access_denied`).
6. Put the **Client ID** in `.env` as `GOOGLE_CLIENT_ID=` and restart `npm run dev`. It ends
   in `.apps.googleusercontent.com` and is not a secret. The client secret is not used: do
   not put it in `.env` or anywhere else.

Google can take from a few minutes to a few hours to apply a new or changed origin, so a
first try may still fail with "no registered origin". Open the app as `localhost`, not
`127.0.0.1`: to Google those are different origins.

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
  components/   Layout, FormField, GoogleSignIn, LanguageSwitcher, Alert, Modal,
                ConfirmDialog, PasswordDialog (asks for the current password),
                ServiceStatusNotice (outage dialog), ThemeSwitch
  auth/         AuthContext (who is signed in), ProtectedRoute
  status/       ServiceStatusContext (which back-end services are down)
  api/          fetch wrapper and typed API calls
  lib/          form validation, theme
  locales/      en.json, es.json — every user-visible string
  styles/       tokens.css (design tokens), global.css
server/src
  http/         routes, input validation, session cookie
  services/     auth.ts — all account rules
  repos/        SQL, one file per table
  security/     password hashing, token generation
  mail/         mailer interface, SMTP implementation, email templates
  migrations/   (../migrations) versioned SQL files, applied in name order
docker-compose.yml     db + mail always; migrate, api, web under the "app" profile
server/Dockerfile      API image (also used by the migrate job)
client/Dockerfile      builds the React app, serves it with nginx
client/nginx.conf      static files, /api proxy, client-side-routing fallback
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
| PATCH | `/api/me` | Update language or theme; with `currentPassword`, also name, email and password |
| GET | `/api/config` | Public settings (Google client ID, languages) |
| GET | `/api/health` | Which services are up: `{ status, services: { database, email } }`; 503 while the database is down |

## Design decisions

- **Sessions are opaque tokens in an httpOnly cookie**, stored hashed in PostgreSQL, rather than
  JWTs. Logout and password reset can then revoke sessions immediately.
- **Changing the name, email or password needs the current password**, not just a session.
  The server checks it; the dialog on the profile page is only how the page asks. A new email
  or password also signs out every other device, so a session left open on a shared computer
  cannot take the account over. A new name signs nobody out.
- **Google owns a Google account's name, email and password.** The server copies the name and
  email from Google at each sign-in, refuses to change them (`managed_by_google`), and sends
  no reset link, so such an account signs in with Google and nothing else. If Google reports
  an email that another account here already uses, the old email is kept.
- **A database outage does not take the API down.** While the database is unreachable each
  request that needs it answers 500 `internal_error`; when it is back, requests work again
  with no restart. The pool's `error` handler in `server/src/db.ts` is what makes this so.
- **The page says which service is down, and turns off what cannot work.** It asks
  `/api/health` on load, every 30 seconds (every 5 during an outage), and at once when a call
  fails. A modal dialog then names what is unavailable: the API server (no usable answer at
  all), the database, or email. Buttons that need a missing service are disabled until it
  is back: every button that calls the API while the API server or database is down, only
  "Send reset link" while email is down. Dismissing the dialog leaves a notice under the
  header. A page loaded during an outage waits instead of showing the visitor as logged out,
  and picks the session up again by itself afterwards.
- **Requests are same-origin.** Vite (development) or nginx (Docker) proxies `/api` to Express,
  so there is no CORS setup and the cookie just works. `sameSite=lax` is the CSRF defence.
- **The server returns error codes; the client owns all wording.** That keeps translation in one
  place.
- **Dependencies are passed in.** `createApp` and `createAuthService` take their mailer, Google
  verifier and database pool as arguments, so tests run the real code against a real database
  and fake only what leaves the machine.
- **Migrations are plain SQL files** run by a 40-line runner, tracked in `schema_migrations`.

## Known gaps

See the end of `CLAUDE.md`.
