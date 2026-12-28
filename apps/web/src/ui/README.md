# Design system

A web of service for people who are old, in a hurry or frightened: a structure they
already know, a white page with garnet letters, and one coral button for what there is
to do. Both builds (served and static) use the same components.

## Where things are

- `styles/tokens.css`: colour (light and dark in one place), type, space, the width of
  the page, corners and motion. A test checks the contrast of every pair in use.
- `styles/base.css`: the bare elements, the coloured bands (`data-surface`) and the five
  meanings (`data-tone`).
- Two layers, `base` and `pieces`: the bare elements, and over them the pieces that take a
  `className`. Who places a piece is in no layer, so its rule wins whatever the order in
  which the files load. A test checks that no piece is left out.
- `fonts.ts`: Gabarito and Hanken Grotesk, served by the application itself.
- `theme.ts`: light, unless the person chose dark. The system is not asked.
- The components, one file each with its stylesheet.
- `map/`: the map, its style and the grouping of markers.
- `pack/`: the six animals. Read `pack/README.md` before using one.
- `brand/`: the logo. `Wordmark` is the one of a page, in both themes; `Logo` draws a single
  version, for the poster and the pictures of links. See `BRAND.md`, at the root.
- `../features/shell/`: what goes around a page. See below.
- `../features/preview/`: the picture that a message shows of a link. It is drawn on the
  server for each report, sighting and shelter, with a photo only while it is public.
- `../platform/feedback.ts`: sound and vibration behind an interface, so that
  the Android app can replace them with `FeedbackProvider`.

## What a colour means

| Tone    | Means                | State tag          |
| ------- | -------------------- | ------------------ |
| `coral` | What you do          |                    |
| `ruby`  | Lost, and danger     | `lost`             |
| `blue`  | Found, and safe      | `inCustody`        |
| `amber` | Seen, and warnings   | `seen`, `pending`  |
| `green` | Home, and "it is it" | `home`, `accepted` |

A state always has its icon and its word. Each tone is a soft ground and the ink that
reads on it: set `data-tone` and paint with `--tone-soft` and `--tone-ink`.

## Which piece

- **Something to press:** `Button`, or `ButtonLink` when it goes somewhere. One primary
  per screen. `inline` keeps the width of the words and `small` is for bars and cards.
- **A part of a page:** `Section`, from side to side. `warm` starts a page, `tint` tells
  one part from the next and `home` is only for animals that are back.
- **Something to know:** `Notice` with its tone; `Highlight` for the one that matters
  most. About paying to get an animal back there is one sentence, and only `MoneyNotice`
  or `useMoneyWarning` write it. It is not for adoptions: a shelter may ask for its costs.
- **The start of a page somebody uses:** `PageHead`, on the plain ground of the page.
- **What to do, in order:** `NumberedSteps`.
- **An animal:** `ReportCard`, as a `row` in a column or as a `tile` in a grid.
  `CardList` does both.
- **Several questions:** `Questions`. They open without scripts too.
- **Where one is:** `Breadcrumbs`. **Anything invented:** `ExampleTag`.
- **A photo for an example:** the ones in `../features/info/examples.ts`, always with an
  `ExampleTag` close by. Their origin is in `public/examples/README.md`.
- **Other boxes and icons:** `Card` and `IconTile`.

## Around a page

- `Shell` has the header, the foot and the bar of a phone. Say which `current` place it
  is; `fill` is for a screen that takes the window, like the map.
- `FlowFrame` is the shell of a form: title, steps, question and `aside`, where the
  preview and `FlowHelp` go. `StepHead` is the question. Without a title it is a single
  column, for answers and goodbyes; `wide` gives it the whole page.
- `StepForm`, in `../features/sighting/`, is a step inside it: what is asked, the way back
  beside the way on, and the reader taken to the first thing to put right. `Problem` says
  what that is next to its question, and `Preview` draws the announcement as it is written.
- `WholeFrame` is a screen on its own, without the bar, that takes the whole page.
- What reaches the edges of the window lines up with the header by
  `padding-inline: var(--page-inline)`. Words stop at `--reading-width`.
- What has its own room at the sides sets `--content-inline: 0px`, so that a list or a
  message inside does not add more.

## Rules

- Texts come from `messages/`, by key. Those of the pages to read go in the `reading`
  file, which the browser does not get as data: see `../i18n/reading.ts`.
- Touch targets are at least 44 px, and nothing depends on colour alone.
- Only `transform` and `opacity` move, nothing loops, and with reduced motion
  things fade or appear. Scripted animations go through `motion.ts`.
- A published place is always a zone of 500 m, with no dot in its middle, and
  the map's credit stays in sight.
- From 1900 px the letter and the page grow together. Look at every screen at 390, 1440
  and 3440 px, in both themes.

## The sample page

Every component in every state, at `/es/showcase`. `next dev` serves it; a build
only carries it with `SHOWCASE=1`, so a production build never does.

```bash
pnpm --filter @levy/web dev
SHOWCASE=1 pnpm --filter @levy/web build
```
