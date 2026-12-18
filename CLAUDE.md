# BlobToy

## The toy

A jelly blob in a cave. Hold to squish it against whatever it is stuck to; let go to launch it toward the
pointer (Space alone launches straight off the surface). While you hold, a dotted arc shows where it will go.
A press on or right beside the blob (within 3 radii) launches up off the surface, leaning toward the side you
pressed; further away it aims at the pointer. It sticks to anything it lands on, then slowly slides down walls
and drops off ceilings. Squishing longer jumps further but leaves a looser grip, and a hot blob ricochets:
restitution grows with heat (0 for a small hop, up to 0.55 at full), so a big launch pings off a surface or two,
squashing on each hit, then sticks. Step 1 of a prototype: the one verb and a room to play it in. No levels,
goals, score or menus yet. The aim is that the verb feels good and looks good.

Code: `src/sim.js` is the rules (pure, fixed step 1/120 s, no DOM, no clock, no Math.random; the same seed and
inputs always give the same state). The physics formulation is cited at its top. `SIM.preview(s)` is the
trajectory arc. `src/world.js` paints the cave once into cached layers (far, mid, room, foreground) and bakes
the lantern's light into a lightmap; `src/render.js` composites them with a little parallax and draws the blob,
and never changes the state. `src/main.js` wires input and the loop. Collision stays plain rectangles: the
rect's `kind` only picks how it is drawn. Tests: `node --test`. `test/runs/` holds real play runs that the tests
replay (`test/replay.js`). Look brief, references and token sheet: `docs/look.md`.

## The colour rule

The blob is the only saturated colour (mint `#58e39a`, lit core `#8ef2bd`, mid `#2fb878`, light `#e6fff1`).
Everything else is a cool slate cave (far `#59647a`, mid `#2c3443`, rock `#7d818a`, outside `#07090d`) with
desaturated materials (wood `#8a6a4c`, pale fungus `#f2d9c2`, ochre lichen `#b39a5e`, never moss green). The one
light is the lantern (`SIM.LANTERN`, warm `#ffd29a`): the baked light, warm rims, the blob's highlight and rim,
the blob's wall shadow and the dust motes all come from its position. No glows that do not come from it. In
greyscale the blob must be the brightest mass in the frame. No UI chrome: charge and aim are read off the blob
(squash, eyes squeezing shut, pupils, tremble) and the preview arc; the one hint line disappears at the first
squish.

## The one command

```
./shot --at <seconds> [--hold <t0:t1[@x/y],...>] [--aim <x,y>] [--seed <n>] [--scale <n>] --out <file.png>
./shot ... --frames <count> [--fps <n>] --out <dir/name.png>      (name-000.png, name-001.png, ...)
./shot ... --layer far|mid|room|fg --out <file.png>                 (one cached cave layer on magenta, to debug)
```

Runs the toy in headless Chrome (no window), plays the scripted holds to the moment given and saves that frame
(600 x 900 world units at `--scale`, default 1.2 = 720 x 1080). Aim points are world units, y down. A hold with
no aim launches along the surface normal. `--frames` records a sequence in one browser session. Useful
scripts: `--hold 0.5:3@450/560 --at 1` (charging, preview arc toward the stone ledge), `--hold 0.5:1.3@30/300`
(lands on the left shelf at 1.47 s), `--hold 0.5:1.3@30/300,2.2:2.5@40/500` (then onto the left wall at 2.80 s,
slides), `--hold 0.5:1.0@420/600` (hangs under the stone ledge from 1.33 s, peels at 1.76 s),
`--hold 0.5:1.4@100/100` (ricochet: off the slab tip at 1.84 s, the floor at 2.41 s, sticks at 2.82 s),
`--hold 0.5:0.85` (floor landing at 1.87 s, no bounce). Find new ones with the sim in node, not by guessing.

## What done means

You ran it, you looked at it, you show me.

1. Ran it: `node --test`, then `./shot` for every moment your change touches (rest, charge, flight, landing,
   wall slide, ceiling hang, ricochet), plus a `--frames` sequence for anything that moves.
2. Looked at it: open every PNG. The blob is small in a full frame: crop and zoom around it to judge the
   squash and the face. Check a greyscale copy too. Say what is wrong. Passing tests is not looking.
3. Show me: give the paths. Never claim it feels good: only someone playing it can say that.

Shots go in `~/.agent-out/verify/<date>/blob-toy/`. Commit with explicit file paths, never `git add .`.
