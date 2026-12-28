# Artwork, sound and rights

Everything you see and hear was made for this project by the scripts in `assets/`. Nothing was taken from a board game,
an image library, an image generator or another product. The concept pictures the project started from are not in the
repository and no part of them is in the game.

## What there is

| Group | Files | Made by |
| --- | --- | --- |
| 12 ingredients | `ingredients/` | `assets/blender/ingredients.py` |
| Pizza layers: crust, sauce and cheese, raw and baked; a sheet with four pieces of each of nine toppings | `pizza/`, `atlas.ts` | `assets/blender/pizza.py` |
| 8 pizzeria owners and 24 customers, each calm and happy | `people/` | `assets/blender/people.py`, `characters.py` |
| 11 action cards, the card back, crates | `cards/` | `assets/blender/props.py`, `scenes.py` |
| Dice, coin, star, trophy, market stall, delivery van, table decoration | `dice/`, `props/` | `assets/blender/props.py` |
| Three rooms for wide, normal and tall screens, the street, the pizza board, the wooden tray | `scenes/` | `assets/blender/scenes.py`, `tray.py` |
| Logo, app icons, picture for shared links | `logo.webp`, `apps/client/public/` | `assets/blender/logo.py` |
| Symbols on buttons | drawn as SVG paths | `apps/client/src/ui/Icon.tsx` |
| Frames, buttons, plates, windows, number cards | CSS | `apps/client/src/styles/` |
| Music: a waltz for mandolin, guitar, accordion and double bass | `music.mp3` | `assets/audio/music.mjs`, tune included |
| Sound effects | made while the game runs | `apps/client/src/lib/audio.ts` |

A pizza is never a picture of a finished pizza. It is put together from the layers at the moment it is needed, so any
combination of ingredients works. Texts and numbers are always real text.

## Making them again

Blender 5.1 is needed; it costs nothing.

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets/blender/ingredients.py -- mushroom olive
npm run assets                  # turns the renders into the small WebP and AVIF files of the game
node assets/audio/music.mjs     # composes and renders the music
```

Every script takes names, to render only those, and `--quick` for a rough picture. All pictures share one camera, one
light and one material library (`assets/blender/lib.py`), which is what makes them look like one family. Renders go to
`assets/blender/out`, which is not in git.

## State of the artwork

The set is complete and consistent, and nothing in it is a placeholder that would have to be replaced before the game
can be shown. It was modelled by scripts, though, not by an artist. This is where an illustrator would improve it most,
in this order:

1. **People** (`people/`, 32 characters × 2 moods). Simple shapes and two moods; hands, clothes and faces could have
   more character.
2. **Action cards** (`cards/`, 11 pictures). Clear, but plainer than the pizzas.
3. **Rooms** (`scenes/table-*`). The pizzeria behind the table could be richer in detail.

To replace a picture, put a PNG with the same name and size into `assets/blender/out/<group>/` and run
`npm run assets`. No code has to change.

## Rights

| Part | Licence | Note |
| --- | --- | --- |
| Pictures, music, sounds, texts | Made for this project | |
| Rubik (interface) | SIL Open Font License 1.1 | Served by our own server |
| Titan One (letters of the logo only) | SIL Open Font License 1.1 | `assets/fonts/TitanOne-LICENSE.txt` |
| `@breezystack/lamejs` | LGPL-3.0 | Encodes the music once on the developer's computer. Not part of the game |
| Libraries in the game and the server | MIT, MIT-0, ISC, BSD-3-Clause | See `package-lock.json` |

"Dough District" is a working title. Before a public release, somebody has to check that the name is free, and that the
rules may be used; see [RULES_PENDING.md](RULES_PENDING.md).
