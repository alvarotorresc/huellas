# What is deleted, and when

Every period lives in [periods.ts](periods.ts), except those of links and pages,
which are rules of what is public and live in the shared package. The clocks run
every quarter of an hour. The figures are provisional until the legal review.

| What                                              | When                                                  | Done by                | Proved by                                |
| ------------------------------------------------- | ----------------------------------------------------- | ---------------------- | ---------------------------------------- |
| Page of a closed report                           | 90 days after closing; the report itself is kept      | `isReportPublic`       | `shared/domain/visibility.test.ts`       |
| Link of an archived or closed sighting            | 12 months after it ended; the record is kept          | `isSightingPublic`     | `shared/domain/visibility.test.ts`       |
| Contact left with a sighting, and its link        | 30 days after it is closed, archived or taken down    | `ContactPurgeClock`    | `test/admin/retention.test.ts`           |
| The same, archived along with a report            | 30 days after that report can no longer reopen (12 m) | `ContactPurgeClock`    | `test/admin/retention.test.ts`           |
| Photos of archived reports and of ended sightings | 12 months, or 6 with the disk past 80 %               | `PhotoPurgeClock`      | `test/admin/retention.test.ts`           |
| Photos of closed reports                          | The same, counted from closing                        | `PhotoPurgeClock`      | `test/admin/retention.test.ts`           |
| Phone of the owner of a report                    | As it closes; 12 months after it is archived          | closing, the purge     | `test/admin/retention.test.ts`           |
| Exact point of a report                           | The same, or as its archived animal comes home        | closing, the purge     | `test/privacy/exact-point.test.ts`       |
| Files no photo uses                               | An hour after they are left behind                    | `OrphanPhotosClock`    | `photos` tests                           |
| Reports and sightings taken down                  | 24 months                                             | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Resolved complaints, lifted suspensions           | 24 months                                             | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Record of the administration                      | 24 months; the database refuses earlier               | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Who read which contact                            | 24 months, also after the account is deleted          | `RevealRetentionClock` | `matches` tests                          |
| Addresses and devices counted by the limits       | 30 days                                               | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Devices known to an inbox                         | When they expire                                      | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Sessions and push subscriptions                   | 90 days after they stop working                       | `ExpiredRecordsClock`  | `expired-records.clock.test.ts`          |
| Sign-in codes, replaced links, request keys       | A day after they are spent                            | `ExpiredRecordsClock`  | `expired-records.clock.test.ts`          |
| Numbers asked for to sign in with Google          | When used, or once expired                            | `ExpiredRecordsClock`  | `expired-records.clock.test.ts`          |
| Text of a sent message                            | 90 days; which report it was about stays              | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Address a sent email went to, hashed, and by whom | 2 days                                                | `OldRecordsClock`      | `test/limits/third-party-mail.test.ts`   |
| What somebody heard through a zone                | 90 days; about a report, not while it can reopen      | `OldRecordsClock`      | `test/clocks/reports.test.ts`            |
| Who asked to adopt                                | 12 months                                             | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Rejected requests to be a shelter                 | 12 months                                             | `OldRecordsClock`      | `test/admin/retention.test.ts`           |
| Address waiting for sign-ups to open              | As soon as it has been told                           | `SignupReopeningClock` | `test/admin/switches.test.ts`            |
| A deleted account                                 | At once; backups must not outlive 35 days             | account erasure        | `test/journeys/account-deletion.test.ts` |
| Photos and words of whoever brought an animal     | With their account, also in the profile made of them  | account erasure        | `test/shelters/erasure.test.ts`          |

Not deleted on purpose: anonymised records, short codes, which are never used
again, and the profile of an animal that was never lost, which stays while its
account does.

## The exact point of a report

It is never public. It is kept for one thing: searching. A report starts its search
from the published zone, but the point is what its owner moves on the map and what
the zone is worked out from, and a report that is brought back searches again. So it
lasts as long as the report can be open:

- A **closed** report never opens again, so the point goes in the same write that
  closes it, however it closes.
- An **archived** one can be brought back for 12 months, and keeps it until then.
  If the animal is said to be home before, it can no longer be brought back, and
  the point goes at once.
- A report **taken down** while open can be put back, and keeps it until the record
  is purged.

The published zone stays: it says nothing that was not already public, and keeps the
record of what happened.
