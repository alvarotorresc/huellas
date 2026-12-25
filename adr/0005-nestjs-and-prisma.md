# 5. NestJS and Prisma for the API

- Status: accepted, except for the job queue: see [10](./0010-a-job-queue-in-the-database.md)
- Date: 2026-12-23

## Context

The API will handle authentication, reports, matching, scheduled reminders and notifications. It has
to stay readable for someone arriving from outside and be testable.

## Decision

[NestJS](https://nestjs.com/) for the application and [Prisma](https://www.prisma.io/) 7 for data
access and migrations.

## Consequences

- Modules, dependency injection and a known place for cross-cutting concerns: validation, errors,
  logging and shutdown.
- Typed queries and migrations kept as SQL files.
- Prisma does not model PostGIS geometry. Spatial columns, indexes and queries are written in SQL,
  always with parameters.
- The generated Prisma client is not committed; `pnpm install` and the root scripts generate it.
- Scheduled work runs inside the API. There is no job queue.
- Prisma 8 is a rewrite with a different client and query API, and it had just been released when the
  project started. Moving to it is left for later.

## Alternatives considered

- **Express or Fastify on their own.** Less code at the start, but every convention would have to be
  invented and documented here.
- **Next.js route handlers as the backend.** The static build has no server, and the Android
  application needs the same API as the web.
- **Drizzle or plain SQL.** Closer to the database, with more to write by hand for the ordinary
  cases.
