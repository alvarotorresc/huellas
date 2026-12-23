# 6. next-intl for texts

- Status: accepted
- Date: 2026-12-23

## Context

The application starts in Spanish only, but adding a language must not mean rewriting screens. Every
text is addressed by key, the language is part of the address, plurals and genders must be expressible
and the same code is built both as a served application and as a static export.

## Decision

[next-intl](https://next-intl.dev/), without its middleware: the locale is a route segment
(`/es/...`) with one static page per supported language. `/` shows the default language; the served
build redirects it to `/es`.

## Consequences

- ICU messages, which cover plural and gender rules of other languages.
- Texts are resolved in Server Components, so a page without interaction does not send its catalogue
  to the browser.
- A missing key is a type error, thanks to the typed catalogue.
- Each page and layout has to call `setRequestLocale` to remain static.
- Adding a language means adding it to `packages/shared` and writing its catalogues.

## Alternatives considered

- **The built-in internationalisation of Next.js.** It does not work with static exports, and in the
  App Router it is left to the application.
- **react-i18next.** Capable, but setting it up for Server Components is manual and ICU needs a
  plugin.
- **Paraglide.** Smaller output, with its own message format instead of ICU by default.
