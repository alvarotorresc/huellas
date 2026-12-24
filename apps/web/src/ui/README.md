# Design system

A conversation in large blocks: a salmon block asks, what you have already
answered sits on it, and you reply below. Both builds (served and static) use
the same components.

## Where things are

- `styles/tokens.css`: colour (light and dark in one place), type, space,
  corners and motion. A test checks the contrast of every pair in use.
- `fonts.ts`: Gabarito and Hanken Grotesk, served by the application itself.
- The components, one file each with its stylesheet.
- `map/`: the map, its style and the grouping of markers.
- `pack/`: the six animals. Read `pack/README.md` before using one.
- `brand/Wordmark.tsx`: the only place that draws the brand.
- `../platform/feedback.ts`: sound and vibration behind an interface, so that
  the Android app can replace them with `FeedbackProvider`.

## Rules

- Texts come from `messages/`, by key.
- Touch targets are at least 48 px, and nothing depends on colour alone.
- Only `transform` and `opacity` move, nothing loops, and with reduced motion
  things fade or appear. Scripted animations go through `motion.ts`.
- A published place is always a zone of 500 m, with no dot in its middle, and
  the map's credit stays in sight.

## The sample page

Every component in every state, at `/es/showcase`. `next dev` serves it; a build
only carries it with `SHOWCASE=1`, so a production build never does.

```bash
pnpm --filter @huellas/web dev
SHOWCASE=1 pnpm --filter @huellas/web build
```
