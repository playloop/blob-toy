# BlobToy

## The toy

A jelly blob in a cave. Hold to squish it against whatever it is stuck to; let go to launch it toward the
pointer (Space alone launches straight off the surface). It sticks to anything it lands on, then slowly slides
down walls and drops off ceilings. Squishing longer jumps further but leaves a looser grip, so a big jump can
slide you right off what you reach. Step 1 of a prototype: the one verb and a room to play it in. No levels,
goals, score or menus yet. The aim is that the verb feels good and looks good.

Code: `src/sim.js` is the rules (pure, fixed step 1/120 s, no DOM, no clock, no Math.random; the same seed and
inputs always give the same state). The physics formulation is cited at its top. `src/render.js` draws a
state and never changes it. `src/main.js` wires input and the loop. Tests: `node --test`.
Look brief and token sheet: `docs/look.md`.

## The colour rule

The blob is the only saturated colour (mint `#58e39a`, deep `#147a52`, light `#e6fff1`). Everything else is a
warm dark cave: back wall `#1f1714`, stone `#3a2c25`, outside `#140f0d`, text `#efe4d6`. The one light is the
lantern (`SIM.LANTERN`, desaturated `#e9c9a0`): slab edges, the blob's highlight and rim, and shadows all come
from its position. No glows that do not come from it. No UI chrome: charge and aim are read off the blob
(squash, eyes squeezing shut, pupils, tremble).

## The one command

```
./shot --at <seconds> [--hold <t0:t1[@x/y],...>] [--aim <x,y>] [--seed <n>] [--scale <n>] --out <file.png>
./shot ... --frames <count> [--fps <n>] --out <dir/name.png>      (name-000.png, name-001.png, ...)
```

Runs the toy in headless Chrome (no window), plays the scripted holds to the moment given and saves that frame
(600 x 900 world units at `--scale`, default 1.2 = 720 x 1080). Aim points are world units, y down. A hold with
no aim launches along the surface normal. `--frames` records a sequence in one browser session. Useful
scripts: `--hold 0.5:1.3@30/300` (charge, fly, land on the left wall at 1.83 s, slide), `--hold 0.5:0.95`
(hang under the middle shelf from 1.36 s, peel off at 1.89 s), `--hold 0.5:0.85` (hard floor landing at 1.875 s).

## What done means

You ran it, you looked at it, you show me.

1. Ran it: `node --test`, then `./shot` for every moment your change touches (rest, charge, flight, landing,
   wall slide, ceiling hang), plus a `--frames` sequence for anything that moves.
2. Looked at it: open every PNG. The blob is small in a full frame: crop and zoom around it to judge the
   squash and the face. Say what is wrong. Passing tests is not looking.
3. Show me: give the paths. Never claim it feels good: only someone playing it can say that.

Shots go in `~/.agent-out/verify/<date>/blob-toy/`. Commit with explicit file paths, never `git add .`.
