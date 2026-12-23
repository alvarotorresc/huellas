# Notifications

`NotificationPort.notify` writes a row in the caller's transaction (the outbox), and
a dispatcher inside the API sends what is due every 10 seconds. Nothing is composed
until then, so a row holds identifiers only.

## What each key needs

| Key                                                          | `entity`         | `params`                                  |
| ------------------------------------------------------------ | ---------------- | ----------------------------------------- |
| `LOGIN_CODE`, `LOGIN_LINK`                                   | `AUTH_CHALLENGE` | none; `recipient` is `null`               |
| `SIGHTING_LINKED`, `STRONG_MATCH`                            | `SIGHTING`       | `lostReportId`; the recipient is a user   |
| `SIGHTING_CONFIRMED`, `LINKED_SIGHTING_UPDATED`              | `SIGHTING`       | `lostReportId`                            |
| `SIGHTING_MAGIC_LINK`                                        | `SIGHTING`       | `token`                                   |
| `SIGHTING_CONFIRMATION_REVERTED`, `CUSTODY_CHECK`            | `SIGHTING`       | none                                      |
| `SHELTER_SIGHTING_CONFIRMED`                                 | `SIGHTING`       | `lostReportId`                            |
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
| `VERIFICATION_RESOLVED`                                      | `VERIFICATION`   | none                                      |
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

## Delivery

- Critical messages go first, then sign-in codes.
- A failed send waits longer each time, up to an hour, and is given up after a day
  (ten minutes for codes and links). While pending, `failedAt` is the first failure.
- A row is locked while it is sent, so two processes never send it twice. A process
  that dies between the send and the commit repeats it with the same identifier,
  which the mail provider drops for a while.
- A critical push is followed by an email after three minutes unless
  `recordDelivery` or `recordOpening` came first. No push sender exists yet, so
  today everything that could be pushed goes by email, and push-only keys are not
  queued.

## Mail

Development writes `.eml` files (`MAIL_SINK_DIR`); tests keep messages in memory.
Production sets `MAIL_TRANSPORT`, and with `brevo` also `BREVO_API_KEY` and
`MAIL_FROM`. `WEB_URL` is where the links point: secrets travel after `#`, and
`/n/:id` is the address of a notification.
