# Contributing

Thank you for wanting to help. Set the project up by following the [README](./README.md); if a step
does not work, that is a bug worth reporting.

## Before writing code

Open an issue first for anything bigger than a small fix, so that nobody builds something that will
not be merged. The project is not deployed yet, and what it should do can still change.

## Branches and commits

- Branch from `main`, using `feat/`, `fix/`, `refactor/`, `docs/`, `test/` or `chore/`.
- [Conventional Commits](https://www.conventionalcommits.org/) in English, imperative mood, first
  line under 72 characters.
- One logical change per commit, and every commit passes lint and tests.
- Changes reach `main` through a pull request with CI green.

## Code

- Code, names and comments are in English. Text that people read is in Spanish and lives in
  translation files, addressed by key.
- TypeScript in strict mode. An `eslint-disable` needs a comment explaining why.
- What people see follows [BRAND.md](./BRAND.md): the logo, the colours, the pack and the voice.
- The simplest thing that works. A new dependency has to earn its place.
- Names, identifiers and domains come from
  [`app-config.ts`](./packages/shared/src/app-config.ts), never written elsewhere.
- Anything that differs between environments is an environment variable, validated in
  [`env.ts`](./apps/api/src/config/env.ts) and listed in `.env.example`.

## API

- Success is `{ data, meta? }`; failure is `{ error: { code, message, details? } }`. The codes are in
  [`packages/shared`](./packages/shared/src/api.ts).
- Routes live under `/api`, plural and in kebab-case. Lists paginate with a cursor.
- SQL is always parameterised. Never build a query by concatenating strings.

## Privacy and security

- Validate every input, and authorise on the server for every resource.
- Phone numbers, email addresses and exact locations never appear in public responses or logs.
- Never commit secrets. A pre-commit hook and CI scan for them.
- Use invented data in development and tests.

## Tests

Every change comes with tests. Coverage must stay at 85 % or above, and code that handles
authentication, contact details or matching reports is expected to reach 95 %.

The API tests use a real database: run `pnpm db:up` and `pnpm db:migrate` first.

CI also builds the web, walks the browser journeys and, when the Android app or what it packages
changes, runs its unit tests and Android Lint. The commands are in the [README](./README.md) and in
[apps/android](./apps/android/README.md).

## Architecture decisions

Structural choices are recorded in [`adr/`](./adr). Add a new record when you change one.

## License

Contributions are licensed under the [AGPL-3.0-or-later](./LICENSE), the same as the project.
