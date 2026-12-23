# 4. Our own PostgreSQL with PostGIS

- Status: accepted
- Date: 2026-12-23

## Context

Most of what Huellas does is about places: what was lost near what was seen, and who should be told.
It also stores contact details and exact locations that must stay private.

## Decision

PostgreSQL with the PostGIS extension, operated by the project on its own server. Authentication is
also the API's own job. Geographic queries are written in SQL, kept together in one module and tested
against a real database.

## Consequences

- Distances, areas and spatial indexes are solved by a mature extension.
- There is one boundary to protect: only the API reaches the database, and personal data is not
  handed to further providers.
- Backups, restores, upgrades and authentication are the project's responsibility. They are real,
  recurring work and have to be in place before real data arrives.
- Development and tests need Docker.

## Alternatives considered

- **A managed backend platform such as Supabase.** It gives authentication and backups for free at
  first, in exchange for another party holding personal data and for limits outside the project's
  control.
- **PostgreSQL without PostGIS**, computing distances in the application or with `earthdistance`.
  It falls short as soon as areas and indexed spatial queries are needed.
