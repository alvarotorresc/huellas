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
- Translation of constraint names into API error codes, interfaces between the API modules, the
  modules themselves still empty, and invented data for development.
- Continuous integration: lint, types, tests with a coverage threshold, builds, secret scanning,
  dependency audit and a check that the schema and the migrations agree.
- Deadlines: reminders for a report at thirty and sixty days and its archive at ninety, renewed or
  reopened with one tap from the email; sightings that expire, with a question first to whoever has
  the animal; and owners linking a sighting they recognise themselves.
