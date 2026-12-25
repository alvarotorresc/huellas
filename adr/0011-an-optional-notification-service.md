# 11. An optional notification service

- Status: accepted
- Date: 2026-12-25

## Context

Choosing the devices of a person, speaking to each push service, retrying and falling back to email is
the same work in every application. [recado-server](https://github.com/alvarotorresc/recado) does it
for several of them, with one history and one daily count of emails. Whoever runs only this application
does not need another service for it.

## Decision

- With `RECADO_URL` and `RECADO_API_KEY`, push and email go through the service. Without them the API
  sends both itself, as before. Nothing else depends on which it is.
- What is sent, to whom, when and with which words stays here: the outbox, quiet hours, the daily
  allowances and the texts. The service gets a message that is ready.
- The email behind an urgent push stays in the outbox. It leaves when no device confirms the push
  within three minutes, also if the service took the push and went down. When the service says that no
  device could take it, the email leaves then.
- For the rest, the service gets the email too, and sends it only if there is no device left or no push
  service takes the message.
- The devices stay with the sessions of this application. The service is told of all those a person has
  before each push, so one whose session ended never gets another message.
- Phones and browsers go on answering to this API. The proof they send is the same for every device of
  a person, since the service sends all of them the same message.
- An urgent email or a code to sign in does not wait for a service that is down: the API sends it
  itself, with the mail provider it is configured with.

## Consequences

- An address and the text of a message are, for a while, also in the database of the service, encrypted.
  Deleting an account erases there what was sent to it. What went to an address without an account,
  codes to sign in included, goes when the service forgets its texts, after `content-hours`.
- A session that ends while the service is down can still get what the service had waiting, for the
  seconds it takes to tell it.
- If the service took an urgent message and could not say so, the message may arrive twice.
- Two ways of sending have to be kept working. The tests cover both.
