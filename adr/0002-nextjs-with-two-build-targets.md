# 2. Next.js with two build targets

- Status: accepted
- Date: 2026-12-23

## Context

Public pages about lost animals must be rendered on the server, so that search engines and link
previews can read them. The Android application packages static files and cannot run a server. The
web and the Android application must offer the same features, and one person builds both.

## Decision

One Next.js application, built twice. The `BUILD_TARGET` variable selects the output in
[`next-config.ts`](../apps/web/src/config/next-config.ts):

| Target   | Output                  | Directory     |
| -------- | ----------------------- | ------------- |
| `server` | Application run by Node | `dist-server` |
| `static` | Static export           | `dist-static` |

Neither uses `.next`, because a static export writes its intermediate build there and would
overwrite a served one.

CI builds both and checks the pages they produce.

## Consequences

- A feature is written once.
- The static build has no server: no redirects, headers, middleware or rendering on request.
  Anything that needs them must be left out of that build, for example through `pageExtensions`.
- A static export only has the routes known at build time. Screens about a record created later take
  its identifier from the query string instead of the path.
- Capacitor answers any path without an extension with the root `index.html`, so `/` renders the home
  page instead of redirecting, and links that open the application arrive through the root.
- The framework adds a noticeable amount of JavaScript to every screen, which matters on cheap
  phones and has to be watched.

## Alternatives considered

SvelteKit, Astro and Nuxt were tried with the same two targets. All of them could do it, and Nuxt and
SvelteKit needed fewer workarounds, especially for dynamic routes inside the packaged application.
Next.js was chosen because the maintainer knows React well, which for a project maintained by one
person weighs more than those workarounds.
