# 10. A job queue in the database

- Status: accepted
- Date: 2026-12-25
- Replaces the part of [5](./0005-nestjs-and-prisma.md) and [8](./0008-clocks-inside-the-api.md) that
  leaves out a job queue

## Context

The outbox, the zone alerts and the clocks each had a timer inside the API that looked for work: every
ten seconds, every ten seconds and every fifteen minutes. A code to sign in took five seconds on
average to leave for no reason, each timer had its own way of not overlapping and of stopping, and one
that failed said so and waited for its next turn.

## Decision

- [recado](https://github.com/alvarotorresc/recado), a queue that keeps its jobs in this same database,
  wakes the API. Its worker runs inside the API: there is still no extra process and no other service.
- A trigger writes the job in the transaction that leaves something to be done, for the moment it is
  due. A job carries nothing: whoever takes it looks at what is due, as the timers did. The rules on
  what is sent, when and in which order have not moved.
- Messages, zone alerts and clocks have a worker each, so that a long round of one does not hold back
  the others. Urgent messages go first within theirs.
- The clocks keep running every fifteen minutes and when the API starts, now from a schedule of the
  queue. Each keeps its lock.
- Every minute a job looks at the messages and the alerts anyway.

## Consequences

- A message leaves about a second after what caused it.
- Several copies of the API share the work without agreeing on anything else.
- What was running when a process died is taken up again by another one, or by the next start.
- A job can run twice, which was already true of the timers and changes nothing.
- The tables of the queue live in a schema, `queue`, that Prisma does not manage. They are installed by
  a migration, and a new version of the queue brings its own.
- recado is not on npm yet. It is installed from its repository at a fixed commit and built during the
  install, which `pnpm-workspace.yaml` allows for that commit only.
