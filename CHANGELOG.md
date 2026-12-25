# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Monorepo with a web application, an API, an Android wrapper and a shared package.
- API foundation: validated configuration, `/health`, a single response format, security headers,
  structured logs without personal data and graceful shutdown.
- Web application built twice from the same code: served and as a static export, with the language
  in the address.
- PostgreSQL with PostGIS for development and the first migration.
- Data model, with its rules enforced by check constraints, partial indexes and triggers, and a
  database role for the API that owns nothing.
- Sign-in without passwords, by a code or a link sent by email or with Google, account deletion, and
  limits against abuse.
- Profiles of animals, lost reports with a page to share and a poster, sightings with or without an
  account, matches between both, and the reveal of contacts under its rules.
- Public list and map, address search, saved reports and alert zones.
- Notifications by email, browser push and Firebase, kept in an outbox.
- Push and email through recado-server, for whoever runs one.
- A job queue in the database that sends each message about a second after what causes it.
- Shelters: verification, members, rescued animals, adoptions and transfers.
- Reports of content, the queue of the administrator, suspensions and figures.
- Android app, with push, camera, links and the session handled natively.
- Deadlines: reminders for a report at thirty and sixty days and its archive at ninety, renewed or
  reopened with one tap from the email; sightings that expire, with a question first to whoever has
  the animal; and owners linking a sighting they recognise themselves.
- Navigation on every page, also inside the forms: a header with its menus, a foot with everything
  there is, and the entry of the pages that explain how it works, the guides and the transparency.
- A front page for whoever arrives without knowing what this is, how it works told with a case, a
  help that is searched with whole sentences, five guides, what is kept and for how long, and the
  credits of the photos.
- The announcement drawn beside the form while it is written, with what stays out of the web said
  under it, and an entry of its own for a found animal and for one that was only seen.
- The map says what it shows and what each colour means, a report what to do when the animal is seen,
  and the shelters have a directory with a search and a map, and a page each. Without a session, the
  pages of one's own explain what they are for, with an example, before asking for an email.
- Emails in one layout, light and dark, each with its text version; an urgent one carries the
  photo, area and time of a sighting only while they are public. Pushes are worded for a locked
  screen and have buttons that only open a screen.
- Shelters say what they need, and their cards show a photo and how many animals wait. The directory
  is searched by name or address, with all of them on its map, and lists every animal in adoption.
- A name and a logo: Levy, a black cat. The icons of the web and of the Android app, a white poster
  that a black and white printer does justice to, and a picture for every link that is shared, made
  for what it is about. How to use them is in `BRAND.md`.
- Invented data for development.
- Production setup with Docker Compose: small images that run without root, secrets in files,
  encrypted backups kept 35 days, restores that erase again what was erased since, and one command
  to update or go back.
- Continuous integration: lint, types, tests with a coverage threshold, builds, secret scanning,
  dependency audit and a check that the schema and the migrations agree.
