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
- Continuous integration: lint, types, tests with a coverage threshold, builds, secret scanning and
  dependency audit.
