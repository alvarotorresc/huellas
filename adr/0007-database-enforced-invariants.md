# 7. The database enforces the invariants

- Status: accepted
- Date: 2026-12-23

## Context

Some rules must hold whatever the code does: a contact is only disclosed to the owner of an accepted
match, a public location never gives away the exact one, a short code is never reused. A rule that
lives only in a service is one forgotten path away from being broken.

## Decision

- Those rules are check constraints, partial unique indexes and triggers, written in SQL migrations
  next to the ones Prisma generates from the schema.
- The API connects as `huellas_app`, a role that owns nothing. It cannot disable a trigger, drop a
  constraint or truncate a table. Migrations run as the owner, with a connection string of their own.
- Every refusal names its constraint. One file,
  [`constraint-errors.ts`](../apps/api/src/common/constraint-errors.ts), says which error code each
  name becomes.
- Tests against a real database try to break every rule, and compare that file with the catalogue of
  the database. CI also fails when the Prisma schema and the migrations differ.

## Consequences

- A defect in a service cannot corrupt the data behind these rules.
- Some rules exist twice, in the database and in the code that gives a friendlier answer first. The
  tests keep the closed sets equal; the rest needs care.
- Prisma does not see check constraints, triggers or partial indexes. Changing one means writing the
  SQL by hand, and the drift check does not cover them: only their tests do.
- A new constraint needs a test and a line in the translation file.
- Outside local development, somebody has to give the role a password before the API can connect.

## Alternatives considered

- **Rules only in the application.** Less SQL, and nothing left when a path forgets to check.
- **Connecting as the owner.** One connection string, but the API could undo its own guarantees.
