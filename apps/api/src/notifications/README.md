# Notifications

`NotificationPort.notify` writes a row in the caller's transaction (the outbox), and
a job of the [queue](../../../../adr/0010-a-job-queue-in-the-database.md), written next to it by
the database, wakes the dispatcher when the row is due. Nothing is composed until then, so a row
holds identifiers only.

## What each key needs

| Key                                                          | `entity`         | `params`                                  |
| ------------------------------------------------------------ | ---------------- | ----------------------------------------- |
| `LOGIN_CODE`, `LOGIN_LINK`                                   | `AUTH_CHALLENGE` | none; `recipient` is `null`               |
| `SIGHTING_LINKED`, `STRONG_MATCH`                            | `SIGHTING`       | `lostReportId`; the recipient is a user   |
| `SIGHTING_CONFIRMED`, `LINKED_SIGHTING_UPDATED`              | `SIGHTING`       | `lostReportId`                            |
| `SIGHTING_MAGIC_LINK`                                        | `SIGHTING`       | `token`                                   |
| `SIGHTING_CONFIRMATION_REVERTED`, `CUSTODY_CHECK`            | `SIGHTING`       | none                                      |
| `SHELTER_CLAIM_REQUESTED`                                    | `SIGHTING`       | `lostReportId`                            |
| `SHELTER_CLAIM_ANSWERED`                                     | `SIGHTING`       | `lostReportId`, `shelterId`               |
| `CONTACT_PERMISSION_REQUESTED`                               | `SIGHTING`       | `lostReportId`, `token`                   |
| `CONTACT_PERMISSION_GRANTED`                                 | `SIGHTING`       | `lostReportId`                            |
| `SHELTER_REPORT_MATCH`                                       | `SIGHTING`       | `count`, optional                         |
| `ANIMAL_NOW_AT_SHELTER`                                      | `SIGHTING`       | `lostReportId`, `shelterId`               |
| `REPORT_REMINDER`, `REPORT_ARCHIVED`, `REPORT_CLOSED_THANKS` | `LOST_REPORT`    | none                                      |
| `ZONE_NEW_REPORT`                                            | `LOST_REPORT`    | `zoneId`                                  |
| `ZONE_NEW_SIGHTING`                                          | `SIGHTING`       | `zoneId`                                  |
| `ZONE_QUIET_DIGEST`                                          | `ZONE_DIGEST`    | `lost`, `seen`, `zoneIds` (comma list)    |
| `TRANSFER_REQUESTED`, `TRANSFER_RESOLVED`                    | `TRANSFER`       | none                                      |
| `ADOPTION_TRANSFER_CODE`                                     | `TRANSFER`       | `token`; `code` (shelter), `email` (copy) |
| `SHELTER_MEMBER_INVITE`                                      | `MEMBERSHIP`     | none; `recipient` may be `null`           |
| `SHELTER_ADOPTION_INTEREST`                                  | `INTEREST`       | none                                      |
| `SHELTER_ANIMAL_RECLAIMED`                                   | `ANIMAL`         | none                                      |
| `SHELTER_FROZEN`                                             | `SHELTER`        | none                                      |
| `VERIFICATION_RESOLVED`                                      | `VERIFICATION`   | `changeId`, for a change of a shelter     |
| `ADMIN_ACCOUNT_FLAGGED`, `CONTENT_REMOVED`                   | `COMPLAINT`      | none                                      |

- A key with several wordings also needs `params.variant`, one of the names in
  `NOTIFICATION_TEXTS`.
- `code`, `token` and `email` are encrypted while the message waits and dropped once
  it is sent. Other params must look like identifiers.
- The same key, recipient, entity and `occurrence` is one message. Give an
  `occurrence` to whatever can happen again about the same entity.
- To cancel, build the key with `dedupeKey` or `criticalDedupeKey`. The recipient in
  it is the identifier in `NotificationRecipient`.
- `STRONG_MATCH` waits two minutes on its own. A `SIGHTING_LINKED` for the same pair
  replaces it.

## Answering from the email

A reminder, the archive notice and the question about an animal still held can wait for quiet hours
or for the daily ration. Each is checked again when it is sent and dropped if it is no longer true.

Their emails carry a link that acts without signing in, after `#`: `r.…` renews or reopens one
report (`/api/v1/report-links`), and the live link of a sighting (`s.…`) answers for it, as the
question about a contact and a confirmation do (`c.…`). A push carries none of them: it only opens
the application, which asks for the `c.…` one once the account it was for is signed in.

## Delivery

- Critical messages go first, then sign-in codes.
- A failed send waits longer each time, up to an hour, and is given up after a day
  (ten minutes for codes and links). While pending, `failedAt` is the first failure.
- Past a few urgent messages a day about one report, those of each hour leave as one,
  written when it is sent about whichever of its sightings still counts.
- An address gets eight emails a day, counted by a keyed hash of it, since anybody
  can leave somebody else's on a sighting and then act on it. Past them the first
  thing each account or sighting says that day still leaves, and the rest waits.
  What the owner of a report is told counts by what it is about, since it is other
  people's doing. Codes and links to get in, urgent alerts to an owner and the mail
  of a shelter stay outside.
- Whoever saw an animal hears of every change of a confirmation, in the order it
  happened: a held or retried one is dropped once a newer one has left, and one
  that takes back what was last said never waits. An owner can say «it is mine»
  about one sighting twice a day, and one account confirms two sightings a day to
  one address at once.
- A row is locked while it is sent, so two processes never send it twice. A process
  that dies between the send and the commit repeats it with the same identifier,
  which the mail provider drops for a while.
- A critical push is followed by an email after three minutes unless
  `recordDelivery` or `recordOpening` came first. Without the keys of
  [push](../push/README.md) everything that could be pushed goes by email, and
  push-only keys are not queued.
- What is not critical waits for the quiet hours of the person to end, on the clock
  of their device.

## Zone alerts

Publishing leaves a row in `zone_fanouts`, written by the database with the job that
wakes the API. Then `zones` matches it, by published points only, and `digest` decides
what each person hears: the first at once, what comes within fifteen minutes together,
three a day (ten at most), nothing during quiet hours. Sightings past those, and a
second report of one account, go out in one `ZONE_QUIET_DIGEST`. Lost animals are
not left for it by what others published: past the few a day, those waiting leave
together, one message an hour at most. Nobody hears twice about the same report or sighting,
and drawing or moving a zone tells nothing about what was published before. A zone
message about several things carries `count`, `lost`, `seen` and `zoneIds`.

## Following a notification

`/n/:id` asks `GET /api/v1/notifications/:id` where to go: the screen, the
identifiers and how things stand now. `POST …/opened` records the tap.
For the question about a contact and for a confirmation it also gives the account that was told
the token to answer it or take it back (`contactToken`), and the screen of the email opens.

## Mail

Development writes `.eml` files (`MAIL_SINK_DIR`); tests keep messages in memory.
Production sets `MAIL_TRANSPORT`, and with `brevo` also `BREVO_API_KEY` and
`MAIL_FROM`. `WEB_URL` is where the links point: secrets travel after `#`, and
`/n/:id` is the address of a notification.
