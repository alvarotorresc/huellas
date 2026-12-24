# 9. A restore repeats the erasures made since the backup

- Status: accepted
- Date: 2026-12-24

## Context

People can delete their account, their pets, their photos and their contact details. Backups are kept
for 35 days, and restoring one must not bring any of that back. The deletions are made in many places:
by each module, by the retention clocks and by the administration.

## Decision

- Triggers note, in the transaction that erases, every deleted row and every personal value emptied:
  table, key, and the dates, flags and states that go with it. Never a value that was erased.
- The notes are copied out of the database with the backups, and every quarter of an hour.
- A restore applies over the older database every note it does not have, and does not open the
  service if one fails.

## Consequences

- Nothing in the application has to remember to write a note, so a new way of deleting is covered. A
  new table has to be added to the triggers, and a test fails until it is, or is said to hold nothing
  anybody erases. A new personal column has to be added to the list of its table.
- An erasure made after the last copy of the notes is lost with the machine.
- The notes are kept 40 days, longer than any backup.
