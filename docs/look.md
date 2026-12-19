# BlobToy: the look (mock process, round 2)

> **Superseded.** This is the round 2 brief, kept as the record of how the look was found. The toy now uses look
> direction B from `mock/look-directions.html`: a root grotto lit by daylight through a crack in the roof, not a
> lantern. The current palette and light rule are in `CLAUDE.md` under "The color rule". Where this file says
> lantern, read it as history.

Round 1 ran the mock steps "compact" and came back as plain boards in a brown cave. This is the full process. A one-room toy
still gets real craft; "small" limits what is built, never how it is shown.

## Step 1. Brief

- **User:** Andrew, on a phone in portrait or a desktop window, playing for a minute and handing it to someone.
- **Job:** squish, aim, fling, and see where you can stick next.
- **First read:** the blob (the brightest, only saturated thing), then the lit edges of the surfaces it can reach.
- **Register:** game. Cosy and a little mysterious: a lantern-lit grotto at night. Dark by default.

## Step 2. Content inventory

One blob. One lantern. Seven surfaces, each a different material so each reads as a different place to land:
a plank shelf on brackets, a mossy stone ledge, a tilted stone slab, a fallen log, a plank hung on ropes,
and a shelf-fungus mushroom (cap plus stem). Floor, walls and ceiling are rock. One line of help until the first
jump. While charging, a dotted arc shows where the jump goes. No score, bar or menu.

## Step 3. Three references (structure, never skin)

- **Hollow Knight** (Team Cherry): rooms are stacks of depth layers, and near-black foreground silhouettes
  frame the edges of the screen so the playfield reads as a window into a deeper place. Light is soft
  transparent shapes plus drifting particles, not a lighting engine. *Take:* a far layer, a mid layer, the
  playfield, a dark foreground frame, motes in the light. *Avoid* what reviewers flag: foreground so dark
  you cannot tell what is solid. Here foreground stays on the outer edges, over the walls, never over a surface.
- **LocoRoco** (SCE Japan Studio): the hero is a soft blob whose squish is the joy, and every surface it
  touches is a chunky, rounded, instantly readable silhouette. *Take:* each surface gets its own
  silhouette (a log is round-ended, a fungus is a dome, a plank has bracket feet), with a soft dark outline,
  so "where can I land" is answered by shape before color.
- **Ori and the Blind Forest** (Moon Studios): the hero stays a clean, high-contrast read against detailed,
  hand-lit grounds, and light direction is faked on the hero with a one-sided rim mask from the key light.
  *Take:* the blob is the brightest, most saturated thing; the world is detailed but lower in contrast; the
  blob's rim and highlight come from the lantern's side; light falls off from the lantern through haze.

Mechanics reference, not look: *Gish* (Cryptic Sea), a sticky tar blob in dark tunnels.

## Step 4. Token sheet

**Light (the memorable thing).** One lantern, hung center-high. A baked lightmap with real soft shadows: every
surface casts a shadow away from the lantern onto the back wall, computed by tracing rays from each light cell
to an area light. Light falls off with distance; ambient is a cool tint, never a brightness lift. This is where
the boldness is spent. Everything else is calm.

Color (restrained, the blob under 10 percent of the frame and the only saturated hue):

| name | value | use |
|---|---|---|
| void | `#07090d` | outside the room |
| far | `#141a24` | far cave layer (blue-slate, low contrast) |
| mid | `#1c2430` | mid layer silhouettes |
| rock | `#2e3540` | slate stone, room rock |
| rock-lit | `#9b8a72` | stone edges facing the lantern (warm, from the light) |
| wood | `#4a3a2c` | planks, log bark (desaturated warm) |
| fungus | `#cdbfae` | mushroom cap (bone), underside `#6d5a5e` (dusty mauve) |
| lichen | `#7a6a46` | ochre lichen on stone (no green: green belongs to the blob) |
| lamp | `#ffd29a` | the lantern and its light |
| ambient | `#3a4a66` | shadow tint |
| text | `#efe6da` | the one hint line |
| blob | `#58e39a` / `#147a52` / `#e6fff1` | the hero (unchanged from round 1) |

Type: `ui-rounded` 600, one size, for the one hint line.

Space: playfield 600 x 900 world units. Blob radius 29 (diameter 58, 9.7 percent of the width).

Depth stack, back to front, with parallax driven by the blob's position (render only, no camera state):
far (shift 0.035 of the blob's offset from center) -> mid (0.018) -> light shaft and haze -> playfield
(fixed) -> blob, drops, splash -> motes -> foreground frame (shift -0.03, opposite way).

Wireframe (world, y down):

```
+------------------------------------------------+  ceiling rock, stalactites (mid layer)
|        ropes ||      chain |                    |
|   [=== hung plank ===]   (lantern)              |
|                                 ___log___      |
|  \ stone slab                  /  tilted        |
|   \                                             |
|                         [ mossy stone ledge ]  |
|[ shelf ]                                        |
|                              ( fungus cap )    |
|             (blob)              | stem |       |
|=========== rock floor, moss, pebbles =========|
foreground: dark ferns bottom corners, roots top corners
```

## Step 5. Convergence check

- "Dark cave, warm lantern, green blob" is close to a default. What makes it this toy's: the shadows are real
  (traced from the lantern, so they move in the right direction for each slab), and each surface is a
  different material with its own silhouette, chosen so landing places read by shape.
- Round 1 used green-free browns; round 2 moves the world to cool slate with warm light, so the mint hero
  separates by temperature as well as saturation. No moss green anywhere: the "moss" is ochre lichen.
- No glows that do not come from the lantern. Motes are lit by the lightmap, so they only show in the light.
- The trajectory dots are the one piece of UI, drawn in the blob's highlight color, small, fading.

## Step 6 and 7. Greyscale first, then the render loop

Greyscale check: every shot is also read desaturated (the blob must still be the first read, surfaces must
separate from the back wall by value, not hue). Loop notes are in the commit history and the report.
