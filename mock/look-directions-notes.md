# Look directions: notes

The page is `mock/look-directions.html`. It holds three whole-level directions, A, B and C, for Andrew to pick one.
Nothing in it goes into the game until he does. The game currently runs the round-2 slate cave (`src/world.js`,
commit 3e070ba). That cave was built piece by piece before this mock step, so treat it as superseded by whichever
direction he picks.

## The shared brief (all three)

- **User:** a player holding a phone in portrait, one thumb on the screen.
- **Job:** read the room as places to stick to, at a glance, and see where the blob is.
- **First read:** the blob. It is the only saturated colour, and in greyscale it is the brightest mass in the
  room. The lamp itself is the only brighter pixel.
- **Register:** game, dark, cosy. One light source per direction, and every rim and shadow comes from it.

Fixed across all three:
- **Collision:** the game's rectangles from `src/sim.js`, untouched. Every piece's top edge sits on its
  collision line. Anything that is not solid reads as not solid: chains, ropes, strings and roots hang thin,
  and back-plane props are lower in value and contrast.
- **The blob:** the approved blob is cut from the game's own renderer at rest (scale 3), so it is identical in
  all three.
- **The phone:** the room is fitted to the width and the space above and below is part of the picture.
  Outside the room is darkened, so the room reads as the stage.

## A. The old mine

- **Material world:** timber props and caps, rail track on packed dirt, ochre and umber rock with gold ore
  flecks, iron chains and brackets.
- **Light:** a hanging oil lamp at the game's lantern spot. Warm `#ffc480`, falloff D0 230, hard shadows
  from a small flame.
- **Pieces:**
  - 4: a scaffold board on an iron bracket.
  - 5 and 7: rock ledges.
  - 6: a strapped beam.
  - 8: a board on chains.
  - 9 and 10: a trestle.
- **Tokens:**
  - outside `#0d0907`
  - rock `#8a6a4e` / `#6f533e`
  - frame rock `#4a3528`
  - timber `#9b734e`, top `#c49a6c`
  - iron `#55504c`
  - ore `#c9a25a`
  - lamp `#ffd6a0`
- **References (structure only):**
  - SteamWorld Dig: a mine read as layered rock with timber that marks where you can stand.
  - Spelunky 2: chunky platform silhouettes with a bright top edge.
  - Little Nightmares: one warm light in a big dark, with the room feeling close.
- **Memorable thing:** the long hard shadows the lamp throws across the rock.

## B. The root grotto

- **Material world:** blue-grey limestone, flowstone drapes, tree roots, a pale bracket fungus and a pale
  mushroom, ochre lichen. No moss green anywhere: green belongs to the blob.
- **Light:** daylight through a crack in the roof (it moves from the lantern spot to the ceiling, at x 372).
  Cool `#d6e6ff`, wide and soft, with a long beam and low mist.
- **Pieces:**
  - 4: a bracket fungus out of the wall.
  - 5 and 7: lichened boulders with a root over them.
  - 6: a fallen branch.
  - 8: a root bridge hung on root strands.
  - 9 and 10: a mushroom.
- **Tokens:**
  - outside `#0a0d12`
  - limestone `#7d8ba0` / `#6c7a90`
  - frame `#56627a`
  - boulder `#a4afc0`
  - root `#6a5653`
  - fungus `#eee5d7`
  - lichen `#d6c896`
- **References (structure only):**
  - Ori and the Blind Forest: the hero as the clean read against soft, misty organic layers.
  - Hollow Knight: a dark foreground frame and depth stacked in layers.
  - Limbo: a single shaft of light doing all the staging.
- **Memorable thing:** the daylight beam with the pieces' shadows cut through it.

## C. The shoebox

- **Material world:** a cardboard diorama on a desk at night. The materials:
  - corrugated kraft walls;
  - layered paper hills and paper stalactites with hard paper shadows;
  - pencil drawings on the back wall;
  - masking tape;
  - real objects as platforms.
- **Light:** a paper lantern at the game's lantern spot. Warm `#ffd6a8`. The paper shadows are a fixed
  drop down and right, so the cut layers read.
- **Pieces:**
  - 4: a taped cardboard tab.
  - 5: a matchbox.
  - 6: a popsicle stick.
  - 7: a torn grey-card rock.
  - 8: a ruler on string with paper clips.
  - 9 and 10: a paper mushroom.
- **Tokens:**
  - outside `#120d0a`
  - kraft `#a88d6e`
  - hills `#b9a284` / `#9c8366` / `#86705a`
  - card edge `#efe6d6`
  - ruler `#d2b483`
  - tape `#d9cba6`
  - grey card `#8d8984`
- **References (structure only):**
  - Tearaway: a world made of paper, with every layer showing it was cut.
  - Yoshi's Crafted World: everyday objects used as platforms, so scale reads as a toy.
  - Paper Mario: flat cutouts with drop shadows to separate the depth planes.
- **Memorable thing:** the toy-scale objects (ruler, matchbox, popsicle stick) as the level.

## Convergence check (what changed from the first draft, and why)

- **All three:**
  - The letterbox rock was as bright as the room, so the room had no edge. Everything outside the room is now
    darkened and the corners vignette.
  - The light now caps below the blob's value, so in greyscale the blob beats the surfaces nearest the lamp.
    Measured luma, blob versus brightest surface:
    - A: 161 vs 103.
    - B: 161 vs 85.
    - C: 162 vs 144.
- **A:**
  - The posts and crossbeam in the back plane read as platforms. They are now darker and lower in contrast,
    and the mid crossbeam was removed.
  - A tunnel mouth read as a door, then as a picture frame. It was replaced with a faint second level of props.
- **B:**
  - The roof crack was the brightest thing in the frame, so it is now a slit in the ceiling.
  - The far chamber read as an egg, then as a dark monolith. It is now a pale ragged opening: farther away is
    lighter in the mist.
  - The roots looked like hair: there are now five tapered roots.
  - The boulders read as bowls: they are now chunky, with a flat top and steep sides.
- **C:**
  - The front grass read as saw teeth, a hazard read. It is now a few soft curled blades at the corners only.
  - A tape strip rendered as a black bar, so it was removed.
  - The matchbox read as a radio. It now has a label, a striker and a row of match heads.
- **Both mushrooms:** they read as stools, so they now have a domed overhang under the flat collision top,
  with gills, spots and a skirt on the stem.

- **Pass 4, the lower half (the brief said an empty lower half is not allowed):**
  - Each room's lower half now has back-plane life on the floor:
    - A: a ladder up to the scaffold board, stacked barrels, a crate, an ore heap and a pick.
    - B: stalagmites, a still pool, grey-blue fern fronds and small pale mushrooms.
    - C: paper pines, a spool of thread, buttons and pencil grass.
  - Below the floor is a designed cutaway, not black:
    - A: a lower gallery with timber sets, a rail, a parked cart and a ladder.
    - B: roots through the rock into a dark stream that reflects the daylight beam.
    - C: the box's front lip, labelled "blob cave" in pencil on tape, and the desk with tape, scissors, scraps,
      a glue stick and a pencil.
  - Ambient was raised in A and B so the lower room reads.
  - Measured mean luma of the lower room: A 36, B 61, C 48.
  - The blob stays the brightest mass: luma 186, against at most 103 (A), 88 (B) and 144 (C).
- **Pass 4, mushrooms:**
  - B's stem ring is now a hanging skirt.
  - C's mushroom is a dusty-rose dome with big spots on a tapered cream stem with a skirt.

## Known weak spots (for the judge)

- A's lower room is still the darkest of the three (lamp-lit by design). Its props read, but at low value.
- The cutaways below the floor are a new idea: the game currently letterboxes that space. Picking a direction
  also means deciding whether the game draws its surroundings.
- All three are still flat-shaded vector work. There is no texture painting yet. Texture comes after a
  direction is picked.
- None of them shows motion (wobble, splats, the preview arc). Those are the game's and unchanged.
