# 8. Scheduled rules run inside the API

- Status: accepted, except for the job queue: see [10](./0010-a-job-queue-in-the-database.md)
- Date: 2026-12-23

## Context

Some things happen because time passes: a suggestion that could not be finished is retried, a photo
file that no row uses is removed, a report nobody says anything about is reminded and then archived,
and a sighting expires. None of them is urgent to the minute, and there is one small server to run
everything on.

## Decision

- A rule of this kind is a clock: `run(now)`, safe to run twice, which decides from what is stored.
  Each module registers its own, so there is no central list.
- One scheduler inside the API runs them all when it starts and every fifteen minutes. There is no
  job queue and no extra process.
- Each clock runs under a PostgreSQL advisory lock named after it, so two processes never run the same
  one at once. A process that dies lets go of the lock with its connection.
- Every round is written to the log: the clock, whether it ran, was skipped or failed, and how long
  it took.
- A deadline counts days of the calendar in `Europe/Madrid`, the only country open: the same time of
  day some days later, also across a change of clocks. Each row that is due is locked and looked at
  again in a transaction of its own.

## Consequences

- Nothing is lost while the API is stopped: whatever fell due is found on the next round.
- A rule can run up to fifteen minutes late.
- Messages have their own dispatcher, which runs every ten seconds.
