# The pack

Six animals drawn with the same grammar as the rest of the design: a solid
silhouette, a doorway between the legs, two eyes and a nose. They keep people
company, look towards what there is to tap and never get in the way.

| Name in code | Shown as  | When it fits                               |
| ------------ | --------- | ------------------------------------------ |
| `mongrel`    | Hache     | A report has just been published, thanks   |
| `alleycat`   | Levy      | Coming home                                |
| `loafcat`    | Siesta    | Nothing happening, night silence           |
| `waterdog`   | Flequillo | Coming home, something that interests them |
| `podenco`    | Antena    | Something that interests them, on colour   |
| `dachshund`  | Metro     | Progress through a form, thanks            |

Levy is the black cat the product is named after. The tip of one of its ears is cut, as
that of the cats of a colony that have been neutered: it is always drawn that way. The
lying cat of the logo is another drawing, in `../brand/`.

## On which ground

`mongrel`, `alleycat`, `dachshund` and `loafcat` read on any ground of the design, in
both themes: garnet and ruby by day, coral and bright ruby at night. `waterdog` and
`podenco` are white and pale: only on a ground with colour (`warm`, `home`, a photo).

They are small and always stand on the edge of something: a card, a photo, the line of
the foot. The photos of real animals are what is looked at, never the drawings.

## Where they never appear

These are moments where a drawing would make light of what is happening. There
is no exception, not even a small or a still one.

1. **While somebody decides.** A sighting on screen, the comparison of two
   photos, the match percentage, the three decision buttons and their second tap.
2. **When something fails.** Errors, validation messages, no connection, a map
   or a photo that does not load.
3. **When a report closes and the animal has not come back**, and everything
   that follows: the confirmation, the closed report and its page.

Also never: on a sensitive photo, on top of or in place of a real photo of an
animal, or in place of the logo.

The components of those moments are tested to render no character
(`data-pack`) and carry `data-grave`, which also clears the foot of the page. A new
component for one of them gets both.

## Behaviour

- They stand on an edge; they do not float.
- Nothing loops. They move once: peeking in, looking, blinking.
- With reduced motion they are already in place and only fade in.
- They are decoration for a screen reader unless the screen is about them.
