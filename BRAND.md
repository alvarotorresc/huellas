# Brand

What makes something look like Levy, for whoever designs or writes for it. How the pages are built is
in [`apps/web/src/ui`](./apps/web/src/ui/README.md).

## The logo

A black cat lying with its tail up is the L. The product is named after a real one. The tip of an ear
is cut, as that of the street cats that have been neutered.

| File in [`brand/`](./brand)  | On                                                                 |
| ---------------------------- | ------------------------------------------------------------------ |
| `logo.svg`                   | White, coral and any light ground                                  |
| `logo-on-dark.svg`           | Charcoal, garnet and any dark ground: still a black cat, outlined  |
| `logo-one-ink.svg`           | Photocopies, stamps and embroidery                                 |
| `logo-one-ink-white.svg`     | One white ink on a colour that is not coral, such as ruby or green |
| `logo-small.svg`             | Under 40 px of height, with a larger face                          |
| `logo-on-dark-small.svg`     | The same on a dark ground                                          |
| `symbol.svg`                 | The cat alone, where the name is already written                   |
| `symbol-on-dark.svg`         | The same on a dark ground                                          |
| `icon.svg`, `icon-small.svg` | The icon of the app, and the one of a browser tab                  |

- Leave clear half the height of the "e" all around.
- Never under 20 px of height on a screen, where the icon goes instead, nor under 8 mm on paper.
- Do not stretch it, change its colours, take the cat away or put it on a photo.
- Do not put the light version on a dark ground, nor pale letters on coral: they cannot be read.

## Colours

Each one always means the same, by day and by night, and never goes alone: there is a word with it.

| Colour         | Light     | Dark      | Means                                          |
| -------------- | --------- | --------- | ---------------------------------------------- |
| Ground         | `#ffffff` | `#1c1819` | White by day, warm charcoal by night           |
| Garnet, blush  | `#430a1d` | `#ffd8ca` | Titles; garnet is also the text by day         |
| Coral          | `#ff937f` | `#ff937f` | What you do: the main button, with garnet text |
| Ruby           | `#b4213f` | `#d2305a` | Lost, and danger                               |
| Blue           | `#1b5e9e` | `#2871bd` | Found, and safe                                |
| Amber          | `#ffc247` | `#ffc247` | Seen, and warnings, with dark text             |
| Green          | `#0e6147` | `#1a7c5b` | Home, and "it is it"                           |
| Soft blush     | `#ffe3db` | `#5e362c` | Soft grounds                                   |
| Black and bone | `#1b0f13` | `#f6ece7` | The logo                                       |

## Typefaces

Gabarito for titles and buttons, Hanken Grotesk to read. Both are free, under the SIL Open Font
License. Icons are from [Phosphor](https://phosphoricons.com), under the MIT licence.

## The pack

Six animals that keep people company, small and standing on the edge of something. They never appear
while somebody decides whether an animal is theirs, when something fails, when a report closes without
the animal back, or on a real photo. Who they are and when they fit:
[`apps/web/src/ui/pack`](./apps/web/src/ui/pack/README.md).

## Photos

The ones of real animals, taken by their people. Never a drawing in their place, and no stock photos.

## Voice

In Spanish, close (`tú`, and `vosotros` to a shelter), in short sentences and everyday words. It does
not promise, does not hurry anybody and does not joke with somebody who is scared.

| Say                                                     | Do not say                                         |
| ------------------------------------------------------- | -------------------------------------------------- |
| Alguien ha visto a Toby. Mira la foto y dinos si es él. | ¡Buenas noticias! Tenemos una posible coincidencia |
| ¿Sigues buscando a Toby?                                | Tu anuncio está a punto de caducar. ¡Actúa ahora!  |
| No hemos podido abrir tu anuncio. Vuelve a intentarlo.  | Error inesperado. Contacte con el administrador    |

## If you publish a modified copy

The code is under the [AGPL](./LICENSE) and you may change it and publish it under the terms of that
licence. The name Levy and its logo are what tells this project from others: a modified copy has to use
a name and a logo of its own, so that nobody takes it for this one. Saying that it is based on Levy is
fine.

What to replace:

- the name, the prefix of the codes and the identifiers, in
  [`app-config.ts`](./packages/shared/src/app-config.ts);
- the logo, in [`apps/web/src/ui/brand`](./apps/web/src/ui/brand),
  [`apps/web/public/brand`](./apps/web/public/brand) and [`brand/`](./brand);
- the icons, in [`apps/web/src/app`](./apps/web/src/app) and
  [`apps/web/public/icons`](./apps/web/public/icons);
- the pictures for links, in [`apps/web/public/share`](./apps/web/public/share);
- the ones of the emails and the notifications, in
  [`apps/web/public/email`](./apps/web/public/email) and
  [`apps/web/public/notifications`](./apps/web/public/notifications);
- the drawings of the Android app, in
  [`res/drawable`](./apps/android/android/app/src/main/res/drawable).
