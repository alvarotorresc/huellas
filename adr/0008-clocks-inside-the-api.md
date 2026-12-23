# 8. Scheduled rules run inside the API

- Status: accepted
- Date: 2026-12-23

## Context

Some things happen because time passes: a suggestion that could not be finished is retried, a photo
file that no row uses is removed, and later reports will be reminded about and archived. None of them
is urgent to the minute, and there is one small server to run everything on.

## Decision

- A rule of this kind is a clock: `run(now)`, safe to run twice, which decides from what is stored.
  Each module registers its own, so there is no central list.
- One scheduler inside the API runs them all when it starts and every fifteen minutes. There is no
  job queue and no extra process.
- Each clock runs under a PostgreSQL advisory lock named after it, so two processes never run the same
  one at once. A process that dies lets go of the lock with its connection.
- Every round is written to the log: the clock, whether it ran, was skipped or failed, and how long
  it took.

## Consequences

- Nothing is lost while the API is stopped: whatever fell due is found on the next round.
- A rule can run up to fifteen minutes late.
- Messages have their own dispatcher, which runs every ten seconds.
