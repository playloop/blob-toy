# BlobToy: the look (brief and token sheet)

Written before any drawing code, per the mock skill steps 1 to 5, kept compact because this is a
toy prototype and the brief asked to build directly.

## Brief

- **User:** Andrew, then a playtester, on a phone in portrait or a desktop window.
- **Job:** squish the blob, let go, watch where it sticks. Nothing else on screen asks for anything.
- **First read:** the blob. It is the only saturated thing in the frame.
- **Register:** game, playful, dark by default. A warm cave at night, one lantern.

## Content inventory

- One line of help, shown until the first launch: "hold to squish, let go to jump". Nothing else.
- No score, no bar, no menu. Charge and aim are read off the blob: how flat it is, how shut its
  eyes are, where its pupils point, how much it trembles.

## References (structure only)

- *World of Goo*: the character IS the physics; squash is never a sprite swap.
- *JellyCar*: a pressure soft body reads as jelly when it wobbles and recovers, so damping is tuned
  for two or three visible wobbles, not zero.
- *Celeste* wall grab: the surface contact is shown by the body itself (and a shadow), no meter.

## Tokens

Colour (restrained: the blob is under 10 percent of the frame and is the only saturated hue):

| name | value | use |
|---|---|---|
| cave-deep | `#140f0d` | outside the room, letterbox |
| cave | `#1f1714` | back wall |
| stone | `#3a2c25` | slab faces |
| stone-lit | `#6b5446` | the lit top edge of a slab |
| lamp | `#e9c9a0` | lantern light, desaturated warm, the only emitter |
| text | `#efe4d6` | the one hint line |
| blob | `#58e39a` | the jelly (mint green: cool against the warm cave) |
| blob-deep | `#147a52` | jelly shadow side and outline |
| blob-light | `#e6fff1` | highlight and rim |

Type: `ui-rounded` (SF Pro Rounded), one size (15 px at 1x), weight 600. Round like the blob.

Space: the playfield is 600 x 900 world units, fitted to the window with the cave colour around it.

## Convergence check

- A mint jelly on a dark background is close to a default. What makes it this toy's: the light
  comes from one lantern hung on the ceiling ledge, the slabs are lit from it (top edges only), and
  the blob's highlight is placed from that lantern's real position, not a fixed upper-left.
- No glow behind the blob. The only light source is the lantern.
- No UI chrome at all. The single hint line fades after the first jump.

**The memorable thing:** the blob's face does the HUD's job. Eyes squeeze shut as it charges, pupils
track the aim, and it trembles near full charge.
