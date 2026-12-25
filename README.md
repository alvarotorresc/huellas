# Levy

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./brand/logo-on-dark.svg" />
  <img src="./brand/logo.svg" alt="" height="96" />
</picture>

> Helping people find lost pets.

[![CI](https://github.com/alvarotorresc/huellas/actions/workflows/ci.yml/badge.svg)](https://github.com/alvarotorresc/huellas/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)

## What it is

Levy is a web and Android application for people who have lost a pet and for people who have seen
or found one. It is meant to be free, non-profit and open source, starting in Spain and in Spanish.

## Status

**In development and not deployed.** There is no public instance and nobody has used it with real
data. The domain and the application identifier are placeholders. The repository still carries
`huellas`, the first name of the project. To run an installation of your own, see
[deploy/](./deploy/README.md).

Running it on your own machine, you can:

- sign in with a code or a link sent by email, and delete the account;
- publish a lost pet, with a page to share, a poster and a map;
- say that you saw or found an animal, with or without an account;
- match sightings with reports, and reach the other person only under the rules that protect their
  contact;
- set alert zones and get notices by email or push;
- act as a shelter: verification, rescued animals, adoptions and transfers;
- moderate what is reported, as the administrator;
- build the Android app.

The automated tests use stand-ins for the services outside the project. **None of this has been
tried against the real thing:**

- email through Brevo;
- push through Firebase or through the push service of a browser;
- signing in with Google;
- the Android app on a phone, or the web on an iPhone.

## Tech stack

| Part     | Technology                                          |
| -------- | --------------------------------------------------- |
| Language | TypeScript                                          |
| Web      | Next.js and React, texts with next-intl             |
| Android  | Capacitor, packaging the static export of the web   |
| API      | NestJS                                              |
| Database | PostgreSQL with PostGIS, through Prisma             |
| Tooling  | pnpm workspaces, Vitest, ESLint, Prettier, lefthook |

## Getting started

### Requirements

- [Node.js](https://nodejs.org/) 24 (see `.nvmrc`)
- [pnpm](https://pnpm.io/installation) 10 or later; it switches to the version pinned in
  `package.json` by itself
- [Docker](https://docs.docker.com/get-docker/) with Compose
- [gitleaks](https://github.com/gitleaks/gitleaks#installing), used by the pre-commit hook

Ports 3100 (web), 3101 (API) and 5439 (database) must be free.

### Setup

```bash
git clone https://github.com/alvarotorresc/huellas.git
cd huellas
pnpm install        # also installs the git hooks and generates code
cp .env.example .env
pnpm db:up          # starts PostgreSQL with PostGIS and waits for it
pnpm db:migrate     # applies the migrations
pnpm db:seed        # optional: invented data to work with
pnpm dev            # web on :3100, API on :3101
```

Check that it works:

```bash
curl http://localhost:3101/health
# {"data":{"status":"ok","database":"up"}}
```

and open <http://localhost:3100>.

No email is sent in development. Each message is written as a file in the `org.example.levy-mail`
folder of the temporary directory of the system (`/tmp` on Linux), or in `MAIL_SINK_DIR` if you set
it. To sign in, ask for a code for any address and read it there; with the invented data,
`marta@example.test` has a lost dog to look after.

`pnpm dev` does not rebuild `packages/shared` when you edit it: restart it after a change there.

### Environment variables

They go in `.env`, at the root. The API refuses to start if one is missing or invalid.

| Variable                 | Required   | Default       | Purpose                                                |
| ------------------------ | ---------- | ------------- | ------------------------------------------------------ |
| `DATABASE_URL`           | Yes        |               | Connection of the API, with the role that owns nothing |
| `MIGRATION_DATABASE_URL` | To migrate |               | Connection of the owner, for migrations and tests      |
| `NODE_ENV`               | No         | `development` | `development`, `test` or `production`                  |
| `API_PORT`               | No         | `3101`        | Port of the API                                        |
| `CORS_ORIGINS`           | No         | none          | Origins allowed to call the API, comma separated       |
| `LOG_LEVEL`              | No         | `info`        | `fatal`, `error`, `warn`, `info`, `debug` or `silent`  |
| `POSTGRES_PORT`          | No         | `5439`        | Local port of the database container                   |

The rest have a local default. Production needs the ones marked, or the API does not start.

| Variable                     | In production | Purpose                                                              |
| ---------------------------- | ------------- | -------------------------------------------------------------------- |
| `APP_SECRET`                 | Required      | At least 32 characters; keys for codes, limits and captcha           |
| `CONTACT_KEYS_FILE`          | Required      | Keys that encrypt contacts, see [`crypto`][crypto]                   |
| `WEB_URL`, `API_URL`         | Required      | Origins of the web and of the API, for links and redirects           |
| `PHOTO_DIR`                  | Required      | Folder of the photos                                                 |
| `MEDIA_URL_SECRET`           | Required      | At least 32 characters; signs the addresses of photos                |
| `MAIL_TRANSPORT`             | Required      | `brevo`, or `sink` to write messages to files                        |
| `BREVO_API_KEY`              | With `brevo`  | Sends the email                                                      |
| `MAIL_FROM`                  | With `brevo`  | Address the email comes from                                         |
| `MAIL_REPLY_TO`              | Optional      | A mailbox somebody reads; without it no email asks for one           |
| `MAIL_SINK_DIR`              | Optional      | Where `sink` writes; required to use it in production                |
| `GEOCODING_URL`              | Optional      | Address search service, CartoCiudad by default                       |
| `VAPID_PUBLIC_KEY`           | Optional      | With the next one, push to browsers, see [`push`][push]              |
| `VAPID_PRIVATE_KEY`          | Optional      | Signs the pushes to browsers                                         |
| `VAPID_SUBJECT`              | Optional      | `mailto:` or URL of who runs the server, the site by default         |
| `RECADO_URL`                 | Optional      | With the next one, push and email go through [recado-server][recado] |
| `RECADO_API_KEY`             | Optional      | The key it gave this application                                     |
| `FCM_CREDENTIALS_FILE`       | Optional      | Firebase service account, for push to the Android app                |
| `GOOGLE_CLIENT_ID`           | Optional      | Turns on signing in with Google, with `GOOGLE_CLIENT_SECRET`         |
| `ANDROID_CERT_SHA256`        | Optional      | For the web server: certificates that sign the Android app           |
| `SESSION_DAYS`               | Optional      | Life of a session, 180 by default                                    |
| `SIGN_IN_CODE_MINUTES`       | Optional      | Life of a sign-in code; also `SIGN_IN_LINK_MINUTES`                  |
| `SIGN_IN_ATTEMPTS`           | Optional      | Wrong codes before a pause of `SIGN_IN_LOCK_MINUTES`                 |
| `TRUSTED_PROXY_HOPS`         | Required      | Reverse proxies in front, `0` with none                              |
| `WEB_SERVER_KEY`             | Optional      | Shared by API and web server, needed with a proxy between            |
| `SIGN_IN_DAILY_EMAILS`       | Optional      | Emails with a code or a link a day, 200 by default                   |
| `SIGN_IN_RESERVED_EMAILS`    | Optional      | Of those, kept for addresses that signed in before, 50               |
| `PHONE_DAILY_REQUESTS`       | Optional      | Owner phone numbers given a day in all, 500 by default               |
| `MAIL_DAILY_CAP`             | Optional      | Emails a day the provider takes, 300 by default                      |
| `SIGNUPS_PAUSE_DISK_PERCENT` | Optional      | Disk use that stops new accounts, 90 in production                   |

The web offers push to browsers only when `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, the same
value as `VAPID_PUBLIC_KEY`, is set in the environment that builds it, and its Google button only
when `GOOGLE_SIGN_IN=1` is.

[crypto]: ./apps/api/src/crypto/README.md
[recado]: https://github.com/alvarotorresc/recado/tree/main/packages/server
[push]: ./apps/api/src/push/README.md

## Scripts

| Command               | What it does                                        |
| --------------------- | --------------------------------------------------- |
| `pnpm dev`            | Web and API, reloading on changes                   |
| `pnpm build`          | Builds the API and both versions of the web         |
| `pnpm lint`           | ESLint and Prettier                                 |
| `pnpm typecheck`      | TypeScript, without emitting                        |
| `pnpm test`           | All tests with coverage; needs the database running |
| `pnpm db:seed`        | Loads invented data for local development           |
| `pnpm contact-keys`   | Creates and rotates the contact keys, after a build |
| `pnpm db:check-drift` | Fails if the Prisma schema and the database differ  |
| `pnpm format`         | Formats everything                                  |
| `pnpm db:up`          | Starts the database                                 |
| `pnpm db:down`        | Stops it, keeping the data                          |
| `pnpm db:migrate`     | Applies pending migrations                          |

The browser journeys need Chrome and a migrated and seeded database:
`pnpm --filter @levy/web e2e`. They write to that database, and `E2E_WEB_PORT`, `E2E_API_PORT`
and `E2E_GEOCODER_PORT` move them to other ports.

After `pnpm build`, run the built applications with `pnpm --filter @levy/api start` and
`pnpm --filter @levy/web start`. `pnpm --filter @levy/web check:builds` verifies what both web
builds produced, and that the map screen has not grown past its ceiling.

## Database

There are two roles. The owner of the tables runs the migrations. The API connects as `levy_app`,
which the migrations create and which owns nothing. The local database accepts both without a
password; anywhere else, set one with `ALTER ROLE levy_app PASSWORD '...'`.

To change the schema, edit [`schema.prisma`](./apps/api/prisma/schema.prisma), run
`pnpm --filter @levy/api db:migrate:new --name <name>`, review the SQL and apply it with
`pnpm db:migrate`. Check constraints, triggers and partial indexes are written by hand in the
migration, with a test that tries to break them and a line in
[`constraint-errors.ts`](./apps/api/src/common/constraint-errors.ts).

The tests create their own databases next to the development one, so they do not touch your data.

The journeys in [`apps/api/test/journeys`](./apps/api/test/journeys) walk whole stories through the
running API, with nothing replaced: a dog lost and found, a report closed without finding it, two
owners claiming one sighting, and an account deleted with a report open.

## Data sources

Publishing is open only inside Spain, checked against an outline loaded by a migration. It is a
derived work of the administrative units of the Instituto Geográfico Nacional, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):
«Obra derivada de BDLJE 2026 CC-BY 4.0 [ign.es](https://www.ign.es)».

The outline covers the land and a strip of about 250 m around it, which reaches into the sea and
across the land borders. Gibraltar, which the source includes, is left out. The
[migration](./apps/api/prisma/migrations/20261223000400_add_spain_area/migration.sql) says how it
was built.

The address search asks [CartoCiudad](https://www.cartociudad.es), the geocoder of the Instituto
Geográfico Nacional, whose data is also licensed CC BY 4.0. Clients that show its results have to
say so.

## Android

The static export of the web inside Capacitor, with push, camera, links and the session handled
natively. You need JDK 21 and the Android SDK, with `ANDROID_HOME` pointing to it.

```bash
pnpm --filter @levy/android apk:debug    # apps/android/android/app/build/outputs/apk/debug/
```

How to build, sign and configure it: [apps/android](./apps/android/README.md). The application
identifier and the domain in [`app-config.ts`](./packages/shared/src/app-config.ts) are placeholders
until the real ones exist.

## Deployment

[deploy/](./deploy/README.md) runs the database, the API, the web and daily encrypted backups with
Docker Compose, behind a reverse proxy of yours: `./deploy/stack update` to start or update it and
`./deploy/stack rollback` to go back.

## Layout

```
apps/
  web/        Next.js application, built served and static
  api/        NestJS API, one folder per module; what modules offer each other is in src/common/ports
  android/    The Android app: Capacitor and its native code
packages/
  shared/     Configuration, types and catalogues used by the others
brand/        The logo in its versions; how to use it is in BRAND.md
deploy/       Production: images, Compose, backups and the guide
adr/          Architecture decision records
```

## Architecture

Requests and responses of the API are checked against schemas in
[`packages/shared/src/api`](./packages/shared/src/api), which the clients use too, and every error
code has its Spanish text there. The helpers are in
[`apps/api/src/common`](./apps/api/src/common).

The same web code produces two builds: one served, for browsers and search engines, and one static
that travels inside the Android application. Both talk to one API, which owns the database. The
reasons behind each choice are in [`adr/`](./adr):

1. [Monorepo with pnpm workspaces](./adr/0001-monorepo-with-pnpm-workspaces.md)
2. [Next.js with two build targets](./adr/0002-nextjs-with-two-build-targets.md)
3. [Android with Capacitor](./adr/0003-android-with-capacitor.md)
4. [Our own PostgreSQL with PostGIS](./adr/0004-own-postgresql-with-postgis.md)
5. [NestJS and Prisma for the API](./adr/0005-nestjs-and-prisma.md)
6. [next-intl for texts](./adr/0006-next-intl-for-texts.md)
7. [The database enforces the invariants](./adr/0007-database-enforced-invariants.md)
8. [Scheduled rules run inside the API](./adr/0008-clocks-inside-the-api.md)
9. [A restore repeats the erasures made since the backup](./adr/0009-restores-repeat-erasures.md)
10. [A job queue in the database](./adr/0010-a-job-queue-in-the-database.md)
11. [An optional notification service](./adr/0011-an-optional-notification-service.md)

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and, for anything that people see, [BRAND.md](./BRAND.md).
To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## License

[AGPL-3.0-or-later](./LICENSE). The name and the logo identify this project: a modified copy that is
published has to use its own, as [BRAND.md](./BRAND.md) explains.
