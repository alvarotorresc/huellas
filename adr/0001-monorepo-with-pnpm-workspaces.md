# 1. Monorepo with pnpm workspaces

- Status: accepted
- Date: 2026-12-23

## Context

Huellas has a web application, an Android application, an API and things all of them must agree on:
types of the API contract, closed catalogues such as species or colours, and the names of
notifications. One person maintains it.

## Decision

A single repository managed with pnpm workspaces:

- `apps/web`, `apps/api` and `apps/android` are the deployable pieces.
- `packages/shared` holds what more than one of them needs. It is compiled with `tsc` and consumed as
  a normal dependency.

One lockfile, one lint and format configuration, one test runner (Vitest, with a project per package
and a single coverage report) and one CI workflow.

## Consequences

- A change to the API contract and to its consumers lands in one pull request and is type checked
  together.
- `packages/shared` has to be built before the others can be type checked or tested. The root scripts
  do it.
- CI checks everything on every change. That is cheap today; if it stops being so, jobs can be
  limited to the packages affected.

## Alternatives considered

- **One repository per application.** Shared code would have to be published or copied, and copies of
  a catalogue drift apart.
- **A build orchestrator such as Nx or Turborepo.** Task caching solves a problem that four small
  packages do not have. pnpm filters are enough.
