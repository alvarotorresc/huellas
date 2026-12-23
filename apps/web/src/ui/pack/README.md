# The pack

Six animals drawn with the same grammar as the rest of the design: a solid
silhouette, a doorway between the legs, two eyes and a nose. They keep people
company, look towards what there is to tap and never get in the way.

| Name in code | Shown as  | When it fits                               |
| ------------ | --------- | ------------------------------------------ |
| `mongrel`    | Hache     | A report has just been published, thanks   |
| `alleycat`   | Tizón     | Coming home                                |
| `loafcat`    | Siesta    | Nothing happening, night silence           |
| `waterdog`   | Flequillo | Coming home, something that interests them |
| `podenco`    | Antena    | The home screen: "what happened?"          |
| `dachshund`  | Metro     | Progress through a form, thanks            |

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
animal, or as the icon of the product.

The components of those moments are tested to render no character
(`data-pack`). A new component for one of them gets the same test.

## Behaviour

- They stand on the edge of a block; they do not float.
- Nothing loops. They move once: peeking in, looking, blinking.
- With reduced motion they are already in place and only fade in.
- They are decoration for a screen reader unless the screen is about them.
